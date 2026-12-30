from uuid import UUID

from celery.result import AsyncResult
from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from app.core.celery_app import celery_app
from app.db.session import AsyncSessionLocal
from app.models import (
    IngestionRun,
    RawNewsItem,
    Source,
)
from app.schemas.ingestion import (
    NewsItemResponse,
    SourceCreate,
    SourceResponse,
)
from app.tasks.ingestion_tasks import (
    collect_all_news,
    collect_single_source,
)


router = APIRouter(
    prefix="/ingestion",
    tags=["News Ingestion"],
)


@router.post(
    "/sources",
    response_model=SourceResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_source(payload: SourceCreate):
    async with AsyncSessionLocal() as session:

        source = Source(
            name=payload.name,
            base_url=str(payload.base_url),
            feed_url=str(payload.feed_url),
            source_type=payload.source_type,
            language=payload.language,
            is_active=True,
            reliability_score=50,
        )

        session.add(source)
        await session.commit()
        await session.refresh(source)

        return source


@router.get(
    "/sources",
    response_model=list[SourceResponse],
)
async def list_sources():
    async with AsyncSessionLocal() as session:

        result = await session.execute(
            select(Source).order_by(Source.name)
        )

        return result.scalars().all()


@router.post("/run", status_code=status.HTTP_202_ACCEPTED)
async def run_all_sources():
    task = collect_all_news.delay()

    return {
        "message": "News collection queued",
        "task_id": task.id,
        "status": "queued",
    }


@router.post(
    "/sources/{source_id}/run",
    status_code=status.HTTP_202_ACCEPTED,
)
async def run_single_source(source_id: UUID):
    async with AsyncSessionLocal() as session:
        source = await session.get(Source, source_id)

        if source is None:
            raise HTTPException(
                status_code=404,
                detail="Source not found",
            )

    task = collect_single_source.delay(str(source_id))

    return {
        "message": "Source collection queued",
        "source_id": str(source_id),
        "task_id": task.id,
        "status": "queued",
    }


@router.get("/jobs/{task_id}")
async def get_job_status(task_id: str):
    result = AsyncResult(task_id, app=celery_app)

    response = {
        "task_id": task_id,
        "status": result.state,
    }

    if result.successful():
        response["result"] = result.result

    elif result.failed():
        response["error"] = str(result.result)

    return response


@router.get("/news", response_model=list[NewsItemResponse])
async def list_news(
    category: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
):
    async with AsyncSessionLocal() as session:

        query = select(RawNewsItem)

        if category:
            query = query.where(
                RawNewsItem.category == category
            )

        query = (
            query
            .order_by(RawNewsItem.published_at.desc().nullslast())
            .limit(limit)
            .offset(offset)
        )

        result = await session.execute(query)

        return result.scalars().all()


@router.get("/runs")
async def list_ingestion_runs(
    limit: int = Query(default=50, ge=1, le=100),
):
    async with AsyncSessionLocal() as session:

        result = await session.execute(
            select(IngestionRun)
            .order_by(IngestionRun.started_at.desc())
            .limit(limit)
        )

        runs = result.scalars().all()

        return [
            {
                "id": str(run.id),
                "source_id": (
                    str(run.source_id)
                    if run.source_id else None
                ),
                "task_id": run.task_id,
                "status": run.status,
                "fetched": run.fetched_count,
                "inserted": run.inserted_count,
                "duplicates": run.duplicate_count,
                "errors": run.error_count,
                "error_message": run.error_message,
                "started_at": run.started_at,
                "finished_at": run.finished_at,
            }
            for run in runs
        ]
