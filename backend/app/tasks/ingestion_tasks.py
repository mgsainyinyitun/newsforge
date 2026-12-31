import asyncio

from celery.utils.log import get_task_logger

from app.core.celery_app import celery_app
from app.db.session import AsyncSessionLocal, engine
from app.ingestion.service import (
    ingest_all_sources,
    ingest_source,
)
from app.services.scheduler_service import record_job_outcome

logger = get_task_logger(__name__)

TASK_NAME = "app.tasks.ingestion_tasks.collect_all_news"


async def run_and_dispose(coroutine):
    try:
        return await coroutine
    finally:
        await engine.dispose()


def _summarize_collection(result: dict) -> tuple[str, str, dict, str | None]:
    results = list(result.get("results") or [])
    total = int(result.get("total_sources") or len(results))
    successful = int(result.get("successful") or 0)
    failed = int(result.get("failed") or 0)
    fetched = sum(int(item.get("fetched") or 0) for item in results)
    inserted = sum(int(item.get("inserted") or 0) for item in results)
    duplicates = sum(int(item.get("duplicates") or 0) for item in results)
    source_details = [
        {
            "source_id": item.get("source_id"),
            "source_name": item.get("source_name"),
            "status": item.get("status"),
            "fetched": int(item.get("fetched") or 0),
            "inserted": int(item.get("inserted") or 0),
            "duplicates": int(item.get("duplicates") or 0),
            "error": item.get("error"),
            "inserted_titles": list(item.get("inserted_titles") or [])[:5],
        }
        for item in results
    ]
    samples = [
        {"source": item.get("source_name"), "title": title}
        for item in results
        for title in (item.get("inserted_titles") or [])[:3]
    ][:20]
    details = {
        "total_sources": total,
        "successful_sources": successful,
        "failed_sources": failed,
        "fetched": fetched,
        "inserted": inserted,
        "duplicates": duplicates,
        "sources": source_details,
        "sample_inserted": samples,
    }
    if total == 0:
        return (
            "skipped",
            "rss_ingestion skipped: no active sources configured",
            details,
            None,
        )
    message = (
        f"rss_ingestion completed: {successful}/{total} sources succeeded, "
        f"fetched {fetched}, inserted {inserted}, duplicates {duplicates}"
    )
    error = None
    status = "completed"
    if failed:
        failed_names = ", ".join(
            str(item.get("source_name") or item.get("source_id"))
            for item in results
            if item.get("status") == "failed"
        )
        message += f", failed {failed} ({failed_names})"
        if successful == 0:
            status = "failed"
            error = f"All sources failed: {failed_names}"
    return status, message, details, error


@celery_app.task(
    bind=True,
    name="app.tasks.ingestion_tasks.collect_all_news",
)
def collect_all_news(self):
    logger.info("Starting collection: %s", self.request.id)

    async def _run():
        try:
            result = await ingest_all_sources(task_id=self.request.id)
        except Exception as exc:
            async with AsyncSessionLocal() as session:
                await record_job_outcome(
                    session,
                    task_name=TASK_NAME,
                    task_id=self.request.id,
                    status="failed",
                    message=f"rss_ingestion failed: {exc}",
                    details={"error": str(exc)[:2000]},
                    error=str(exc)[:4000],
                )
                await session.commit()
            raise
        status, message, details, error = _summarize_collection(result)
        async with AsyncSessionLocal() as session:
            await record_job_outcome(
                session,
                task_name=TASK_NAME,
                task_id=self.request.id,
                status=status,
                message=message,
                details=details,
                error=error,
            )
            await session.commit()
        logger.info("Collection completed: %s", message)
        return result

    return asyncio.run(run_and_dispose(_run()))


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
