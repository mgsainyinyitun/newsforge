import asyncio
from datetime import datetime, timezone

from celery.utils.log import get_task_logger
from redis.asyncio import Redis

from app.core.celery_app import celery_app
from app.core.config import settings
from app.db.session import AsyncSessionLocal, engine
from app.services.scheduler_service import run_due_jobs

logger = get_task_logger(__name__)


async def _dispose(coroutine):
    try:
        return await coroutine
    finally:
        await engine.dispose()


async def _write_heartbeat() -> dict:
    client = Redis.from_url(settings.redis_url, decode_responses=True)
    try:
        now = datetime.now(timezone.utc).isoformat()
        await client.set("nf:beat:heartbeat", now, ex=180)
        return {"status": "ok", "heartbeat": now}
    finally:
        await client.aclose()


async def _run_tick() -> dict:
    async with AsyncSessionLocal() as session:
        queued = await run_due_jobs(session)
        await session.commit()
        return {"status": "ok", "queued": queued}


@celery_app.task(
    bind=True,
    name="app.tasks.system_tasks.scheduler_heartbeat",
)
def scheduler_heartbeat(self):
    return asyncio.run(_dispose(_write_heartbeat()))


@celery_app.task(
    bind=True,
    name="app.tasks.system_tasks.scheduler_tick",
)
def scheduler_tick(self):
    result = asyncio.run(_dispose(_run_tick()))
    logger.info("Scheduler tick: %s", result)
    return result
