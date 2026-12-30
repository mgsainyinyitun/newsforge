import asyncio

from celery.utils.log import get_task_logger

from app.core.celery_app import celery_app
from app.db.session import engine
from app.ingestion.service import (
    ingest_all_sources,
    ingest_source,
)


logger = get_task_logger(__name__)


async def run_and_dispose(coroutine):
    try:
        return await coroutine
    finally:
        await engine.dispose()


@celery_app.task(
    bind=True,
    name="app.tasks.ingestion_tasks.collect_all_news",
)
def collect_all_news(self):
    logger.info("Starting collection: %s", self.request.id)

    result = asyncio.run(
        run_and_dispose(
            ingest_all_sources(task_id=self.request.id)
        )
    )

    logger.info("Collection completed: %s", result)

    return result


@celery_app.task(
    bind=True,
    name="app.tasks.ingestion_tasks.collect_single_source",
)
def collect_single_source(self, source_id: str):
    logger.info("Collecting source: %s", source_id)

    result = asyncio.run(
        run_and_dispose(
            ingest_source(
                source_id=source_id,
                task_id=self.request.id,
            )
        )
    )

    logger.info("Source collection result: %s", result)

    return result
