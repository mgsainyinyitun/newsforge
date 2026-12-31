import asyncio
from uuid import UUID

from celery.utils.log import get_task_logger
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.celery_app import celery_app
from app.db.session import AsyncSessionLocal, engine
from app.models import Video
from app.services.scheduler_service import record_job_outcome
from app.services.video import (
    automation_service,
    direction_service,
    narration_service,
    render_service,
    script_service,
    storyboard_service,
)
from app.services.video.video_service import log_video_event, set_video_status, utcnow

logger = get_task_logger(__name__)

SCHEDULED_VIDEO_TASK = "app.tasks.video_tasks.scheduled_video_generation"
RUN_VIDEO_PIPELINE_TASK = "app.tasks.video_tasks.run_video_pipeline"


async def _dispose(coroutine):
    try:
        return await coroutine
    finally:
        await engine.dispose()


async def _mark_failed(video_id: UUID, error: Exception) -> None:
    try:
        async with AsyncSessionLocal() as session:
            video = await session.get(Video, video_id)
            if video is not None and video.status not in {
                "PUBLISHED",
                "APPROVED",
                "PENDING_APPROVAL",
            }:
                await set_video_status(
                    session,
                    video,
                    "FAILED",
                    event_type="video.task_failed",
                    message=f"Video task failed: {str(error)[:300]}",
                    details={"error": str(error)[:2000]},
                    severity="error",
                )
                await session.commit()
    except Exception:
        logger.exception("Could not mark video %s as failed", video_id)


def _run_video_task(video_id: str, coroutine_factory):
    task_uuid = UUID(str(video_id))
    try:
        return asyncio.run(_dispose(coroutine_factory(task_uuid)))
    except Exception as exc:
        asyncio.run(_dispose(_mark_failed(task_uuid, exc)))
        raise


@celery_app.task(bind=True, name="app.tasks.video_tasks.generate_video_script")
def generate_video_script_task(self, video_id: str):
    logger.info("Generating video script for %s", video_id)
    return _run_video_task(
        video_id,
        lambda uuid: script_service.generate_script(uuid, actor="celery"),
    )


@celery_app.task(bind=True, name="app.tasks.video_tasks.generate_video_storyboard")
def generate_video_storyboard_task(self, video_id: str):
    logger.info("Generating video storyboard for %s", video_id)
    return _run_video_task(
        video_id,
        lambda uuid: storyboard_service.generate_storyboard(uuid, actor="celery"),
    )


@celery_app.task(bind=True, name="app.tasks.video_tasks.generate_video_edit_plan")
def generate_video_edit_plan_task(self, video_id: str):
    logger.info("Generating animation plan for %s", video_id)
    return _run_video_task(
        video_id,
        lambda uuid: direction_service.generate_edit_plan(uuid, actor="celery"),
    )


@celery_app.task(bind=True, name="app.tasks.video_tasks.generate_video_narration")
def generate_video_narration_task(self, video_id: str):
    logger.info("Generating video narration for %s", video_id)
    return _run_video_task(
        video_id,
        lambda uuid: narration_service.generate_narration(uuid, actor="celery"),
    )


@celery_app.task(bind=True, name="app.tasks.video_tasks.render_video_preview")
def render_video_preview_task(self, video_id: str):
    logger.info("Rendering preview video for %s", video_id)
    return _run_video_task(
        video_id,
        lambda uuid: render_service.render_video(
            uuid, render_type="preview", actor="celery"
        ),
    )


@celery_app.task(bind=True, name="app.tasks.video_tasks.render_video_final")
def render_video_final_task(self, video_id: str):
    logger.info("Rendering final video for %s", video_id)
    return _run_video_task(
        video_id,
        lambda uuid: render_service.render_video(
            uuid, render_type="final", actor="celery"
        ),
    )


def _video_selection_outcome(
    result: dict,
    queued: list[dict],
) -> tuple[str, str, dict, str | None]:
    reason = result.get("reason")
    selected = list(result.get("selected") or [])
    details = {
        "reason": reason,
        "selected": selected,
        "queued_pipeline_tasks": queued,
        "selected_count": len(selected),
        "created_today": result.get("created_today"),
        "max_per_day": result.get("max_per_day"),
        "max_per_run": result.get("max_per_run"),
        "format_preference": result.get("format_preference"),
    }
    if reason == "daily_limit_reached":
        return (
            "skipped",
            (
                "video_generation skipped: daily video limit reached "
                f"({result.get('created_today')}/{result.get('max_per_day')} created today)"
            ),
            details,
            None,
        )
    if reason == "no_eligible_articles":
        return (
            "skipped",
            "video_generation skipped: no published articles without a video project",
            details,
            None,
        )
    if selected:
        items = []
        for item in selected[:3]:
            items.append(f"{item.get('format')} — {item.get('article_title')}")
        more = f" (+{len(selected) - 3} more)" if len(selected) > 3 else ""
        return (
            "completed",
            f"video_generation queued {len(selected)} "
            f"{'video' if len(selected) == 1 else 'videos'}: "
            f"{'; '.join(items)}{more}",
            details,
            None,
        )
    return (
        "skipped",
        "video_generation skipped: no eligible articles selected",
        details,
        None,
    )


@celery_app.task(
    bind=True,
    name="app.tasks.video_tasks.scheduled_video_generation",
)
def scheduled_video_generation(self):
    logger.info("Starting scheduled video generation: %s", self.request.id)

    async def _run():
        try:
            async with AsyncSessionLocal() as session:
                result = await automation_service.prepare_scheduled_video_batch(
                    session, actor="video-automation"
                )
                queued: list[dict] = []
                for item in result.get("selected") or []:
                    task = celery_app.send_task(
                        RUN_VIDEO_PIPELINE_TASK,
                        args=[item["video_id"]],
                    )
                    queued.append(
                        {
                            "video_id": item["video_id"],
                            "task_id": task.id,
                            "format": item.get("format"),
                            "article_title": item.get("article_title"),
                        }
                    )
                result["queued_pipeline_tasks"] = queued
                status, message, details, error = _video_selection_outcome(
                    result, queued
                )
                await record_job_outcome(
                    session,
                    task_name=SCHEDULED_VIDEO_TASK,
                    task_id=self.request.id,
                    status=status,
                    message=message,
                    details=details,
                    error=error,
                )
                await session.commit()
                return result
        except Exception as exc:
            async with AsyncSessionLocal() as session:
                await record_job_outcome(
                    session,
                    task_name=SCHEDULED_VIDEO_TASK,
                    task_id=self.request.id,
                    status="failed",
                    message=f"video_generation failed: {exc}",
                    details={"error": str(exc)[:2000]},
                    error=str(exc)[:4000],
                )
                await session.commit()
            raise

    result = asyncio.run(_dispose(_run()))
    logger.info("Scheduled video generation finished: %s", result)
    return result


@celery_app.task(
    bind=True,
    name="app.tasks.video_tasks.run_video_pipeline",
)
def run_video_pipeline_task(self, video_id: str):
    logger.info("Starting automated video pipeline for %s", video_id)
    result = _run_video_task(
        video_id,
        lambda uuid: automation_service.run_video_pipeline(
            uuid, actor="video-automation"
        ),
    )
    logger.info("Automated video pipeline finished for %s: %s", video_id, result)
    return result
