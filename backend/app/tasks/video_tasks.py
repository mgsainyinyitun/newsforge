import asyncio
from uuid import UUID

from celery.utils.log import get_task_logger
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.celery_app import celery_app
from app.db.session import AsyncSessionLocal, engine
from app.models import Video
from app.services.video import narration_service, render_service, script_service, storyboard_service
from app.services.video.video_service import log_video_event, set_video_status, utcnow

logger = get_task_logger(__name__)


async def _dispose(coroutine):
    try:
        return await coroutine
    finally:
        await engine.dispose()


async def _mark_failed(video_id: UUID, error: Exception) -> None:
    try:
        async with AsyncSessionLocal() as session:
            video = await session.get(Video, video_id)
            if video is not None and video.status not in {"PUBLISHED", "APPROVED"}:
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
