import asyncio
from uuid import UUID

from celery.utils.log import get_task_logger

from app.core.celery_app import celery_app
from app.db.session import AsyncSessionLocal, engine
from app.orchestration.pipeline import run_story_pipeline
from app.services.story_service import (
    discover_story_candidates as discover_story_candidates_service,
)
from app.services.story_service import (
    select_stories_for_pipeline,
)


logger = get_task_logger(__name__)


async def run_and_dispose(coroutine):
    try:
        return await coroutine
    finally:
        await engine.dispose()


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
        async with AsyncSessionLocal() as session:
            result = await discover_story_candidates_service(
                session,
                window_hours=window_hours,
                max_items=max_items,
                max_new_stories=max_new_stories,
            )
            await session.commit()
            return result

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
        async with AsyncSessionLocal() as session:
            return await select_stories_for_pipeline(session, limit=limit)

    result = asyncio.run(run_and_dispose(_run()))
    selected = result.get("selected", [])
    for story_id in selected:
        run_story_pipeline_task.delay(story_id)

    result["queued_pipeline_tasks"] = selected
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
