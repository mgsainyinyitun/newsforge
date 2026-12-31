import asyncio
from uuid import UUID

from celery.utils.log import get_task_logger

from app.core.celery_app import celery_app
from app.db.session import AsyncSessionLocal, engine
from app.orchestration.pipeline import run_story_pipeline
from app.services.scheduler_service import record_job_outcome
from app.services.story_service import (
    discover_story_candidates as discover_story_candidates_service,
)
from app.services.story_service import (
    select_stories_for_pipeline,
)

logger = get_task_logger(__name__)

DISCOVERY_TASK = "app.tasks.editorial_tasks.discover_story_candidates"
SELECTION_TASK = "app.tasks.editorial_tasks.select_and_start_stories"


async def run_and_dispose(coroutine):
    try:
        return await coroutine
    finally:
        await engine.dispose()


def _selection_message(result: dict) -> tuple[str, str, dict, str | None]:
    reason = result.get("reason")
    selected_stories = list(result.get("selected_stories") or [])
    published_today = result.get("published_today")
    max_articles = result.get("max_articles_per_day")
    slots = result.get("slots_remaining_before_run")
    details = {
        "reason": reason,
        "selected_count": len(selected_stories),
        "selected_stories": selected_stories,
        "published_today": published_today,
        "max_articles_per_day": max_articles,
        "slots_remaining_before_run": slots,
        "queued_pipeline_tasks": result.get("queued_pipeline_tasks")
        or result.get("selected")
        or [],
    }
    if reason == "max_articles_per_day_reached":
        return (
            "skipped",
            f"story_selection skipped: daily published limit reached "
            f"({published_today}/{max_articles} published today)",
            details,
            None,
        )
    if reason == "api_key_not_configured":
        return (
            "skipped",
            "story_selection skipped: no LLM provider API key is configured",
            details,
            None,
        )
    if reason == "budget_exceeded":
        budget = result.get("budget") or {}
        return (
            "skipped",
            f"story_selection skipped: LLM budget exceeded "
            f"(daily ${budget.get('daily_spent_usd', 0):.4f}/${budget.get('daily_limit_usd', 0):.2f}, "
            f"monthly ${budget.get('monthly_spent_usd', 0):.4f}/${budget.get('monthly_limit_usd', 0):.2f})",
            {**details, "budget": budget},
            None,
        )
    if reason == "concurrency_limit_reached":
        return (
            "skipped",
            f"story_selection skipped: agent concurrency limit reached "
            f"({result.get('running_agent_runs')}/{result.get('max_concurrent_agent_runs')} running)",
            details,
            None,
        )
    if reason == "active_pipeline_limit_reached":
        return (
            "skipped",
            f"story_selection skipped: active pipeline limit reached "
            f"({result.get('active_pipelines')}/{result.get('max_concurrent_agent_runs')} active)",
            details,
            None,
        )
    if reason == "no_capacity":
        return (
            "skipped",
            f"story_selection skipped: no free capacity "
            f"(limit={result.get('requested_limit')}, concurrency slots={result.get('concurrency_slots')}, "
            f"published slots={result.get('slots_remaining')})",
            details,
            None,
        )
    if selected_stories:
        titles = "; ".join(
            str(item.get("headline") or item.get("id"))
            for item in selected_stories[:3]
        )
        more = (
            f" (+{len(selected_stories) - 3} more)"
            if len(selected_stories) > 3
            else ""
        )
        return (
            "completed",
            f"story_selection selected {len(selected_stories)} "
            f"{'story' if len(selected_stories) == 1 else 'stories'}: "
            f"{titles}{more}",
            details,
            None,
        )
    return (
        "skipped",
        f"story_selection skipped: no eligible discovered stories "
        f"(published today {published_today}/{max_articles}, slots remaining {slots})",
        details,
        None,
    )


@celery_app.task(
    bind=True,
    name="app.tasks.editorial_tasks.discover_story_candidates",
)
def discover_story_candidates(
    self,
    window_hours: int = 48,
    max_items: int = 200,
    max_new_stories: int = 30,
):
    logger.info("Starting story discovery: %s", self.request.id)

    async def _run():
        try:
            async with AsyncSessionLocal() as session:
                result = await discover_story_candidates_service(
                    session,
                    window_hours=window_hours,
                    max_items=max_items,
                    max_new_stories=max_new_stories,
                )
                processed = int(result.get("processed") or 0)
                new_stories = int(result.get("new_stories") or 0)
                linked_items = int(result.get("linked_items") or 0)
                if processed == 0:
                    status = "skipped"
                    message = (
                        "story_discovery skipped: no unlinked news items in the window"
                    )
                else:
                    status = "completed"
                    message = (
                        f"story_discovery completed: processed {processed} items, "
                        f"created {new_stories} new stories, linked {linked_items} items"
                    )
                await record_job_outcome(
                    session,
                    task_name=DISCOVERY_TASK,
                    task_id=self.request.id,
                    status=status,
                    message=message,
                    details={
                        "window_hours": window_hours,
                        "processed_items": processed,
                        "new_stories": new_stories,
                        "linked_items": linked_items,
                        "new_story_titles": list(result.get("new_story_titles") or []),
                        "reason": result.get("reason"),
                    },
                )
                await session.commit()
                return result
        except Exception as exc:
            async with AsyncSessionLocal() as session:
                await record_job_outcome(
                    session,
                    task_name=DISCOVERY_TASK,
                    task_id=self.request.id,
                    status="failed",
                    message=f"story_discovery failed: {exc}",
                    details={"error": str(exc)[:2000]},
                    error=str(exc)[:4000],
                )
                await session.commit()
            raise

    result = asyncio.run(run_and_dispose(_run()))
    logger.info("Story discovery completed: %s", result)
    return result


@celery_app.task(
    bind=True,
    name="app.tasks.editorial_tasks.select_and_start_stories",
)
def select_and_start_stories(self, limit: int | None = None):
    logger.info("Starting story selection: %s", self.request.id)

    async def _run():
        try:
            async with AsyncSessionLocal() as session:
                result = await select_stories_for_pipeline(session, limit=limit)
                selected = result.get("selected", [])
                for story_id in selected:
                    run_story_pipeline_task.delay(story_id)
                result["queued_pipeline_tasks"] = selected
                status, message, details, error = _selection_message(result)
                await record_job_outcome(
                    session,
                    task_name=SELECTION_TASK,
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
                    task_name=SELECTION_TASK,
                    task_id=self.request.id,
                    status="failed",
                    message=f"story_selection failed: {exc}",
                    details={"error": str(exc)[:2000]},
                    error=str(exc)[:4000],
                )
                await session.commit()
            raise

    result = asyncio.run(run_and_dispose(_run()))
    logger.info("Story selection completed: %s", result)
    return result


@celery_app.task(
    bind=True,
    name="app.tasks.editorial_tasks.run_story_pipeline",
)
def run_story_pipeline_task(self, story_id: str):
    logger.info("Starting editorial pipeline for story %s", story_id)

    try:
        story_uuid = UUID(str(story_id))
    except (TypeError, ValueError):
        return {"story_id": str(story_id), "status": "invalid_story_id"}

    result = asyncio.run(
        run_and_dispose(run_story_pipeline(story_uuid))
    )
    logger.info("Editorial pipeline finished for story %s: %s", story_id, result)
    return result
