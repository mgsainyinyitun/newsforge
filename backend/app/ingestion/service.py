from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.db.session import AsyncSessionLocal
from app.ingestion.categorizer import categorize_news
from app.ingestion.fetcher import fetch_feed
from app.models import IngestionRun, RawNewsItem, Source


async def ingest_source(
    source_id: UUID,
    task_id: str | None = None,
) -> dict:
    if isinstance(source_id, str):
        source_id = UUID(source_id)

    async with AsyncSessionLocal() as session:

        source = await session.get(Source, source_id)

        if source is None:
            raise ValueError(f"Source not found: {source_id}")

        run = IngestionRun(
            source_id=source.id,
            task_id=task_id,
            status="running",
        )

        session.add(run)
        await session.commit()
        await session.refresh(run)

        run_id = run.id

        try:
            if not source.feed_url:
                raise ValueError("Source has no RSS feed URL")

            items = await fetch_feed(source.feed_url)

            inserted_count = 0
            inserted_titles: list[str] = []

            for item in items:
                values = {
                    **item,
                    "source_id": source.id,
                    "category": categorize_news(
                        item["title"],
                        item["summary"],
                    ),
                }

                statement = (
                    insert(RawNewsItem)
                    .values(**values)
                    .on_conflict_do_nothing(
                        index_elements=["canonical_url"]
                    )
                )

                result = await session.execute(statement)

                if result.rowcount:
                    inserted_count += 1
                    if len(inserted_titles) < 10:
                        inserted_titles.append(str(item.get("title") or "")[:200])

            duplicate_count = len(items) - inserted_count

            run.fetched_count = len(items)
            run.inserted_count = inserted_count
            run.duplicate_count = duplicate_count
            run.error_count = 0
            run.status = "completed"

            source.last_fetched_at = datetime.now(timezone.utc)
            source.last_status = "success"
            source.last_error = None

            run.finished_at = datetime.now(timezone.utc)

            await session.commit()

            return {
                "source_id": str(source.id),
                "source_name": source.name,
                "status": run.status,
                "fetched": len(items),
                "inserted": inserted_count,
                "duplicates": duplicate_count,
                "inserted_titles": inserted_titles,
            }

        except Exception as exc:
            await session.rollback()

            run = await session.get(IngestionRun, run_id)
            source = await session.get(Source, source_id)

            run.status = "failed"
            run.error_count = 1
            run.error_message = str(exc)[:4000]
            run.finished_at = datetime.now(timezone.utc)

            source.last_status = "failed"
            source.last_error = str(exc)[:4000]

            await session.commit()

            return {
                "source_id": str(source_id),
                "source_name": source.name,
                "status": "failed",
                "error": str(exc),
            }


async def ingest_all_sources(task_id: str | None = None) -> dict:
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(Source.id).where(Source.is_active.is_(True))
        )
        source_ids = list(result.scalars().all())

    results = []

    # Keep the initial collector simple and sequential.
    # We can introduce bounded concurrency after measuring load.
    for source_id in source_ids:
        result = await ingest_source(
            source_id,
            task_id=task_id,
        )
        results.append(result)

    successful = sum(
        1 for item in results
        if item["status"] == "completed"
    )

    failed = len(results) - successful

    return {
        "total_sources": len(results),
        "successful": successful,
        "failed": failed,
        "results": results,
    }
