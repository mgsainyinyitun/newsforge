import asyncio
import shutil
import time
from datetime import datetime, timedelta, timezone

import httpx
from redis.asyncio import Redis
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.celery_app import celery_app
from app.core.config import settings
from app.core.llm_config import (
    SUPPORTED_PROVIDERS,
    provider_base_url,
    provider_is_configured,
)
from app.models import AgentRun, LLMUsage

HEARTBEAT_KEY = "nf:beat:heartbeat"
STATUS_ORDER = {"healthy": 0, "warning": 1, "error": 2}


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _component(
    *,
    key: str,
    name: str,
    status: str,
    message: str,
    latency_ms: int | None = None,
    details: dict | None = None,
) -> dict:
    return {
        "key": key,
        "name": name,
        "status": status,
        "message": message,
        "latency_ms": latency_ms,
        "details": details or {},
        "checked_at": _iso(_now()),
    }


async def _check_database(session: AsyncSession) -> dict:
    started = time.perf_counter()
    try:
        await session.execute(text("SELECT 1"))
        latency = int((time.perf_counter() - started) * 1000)
        return _component(
            key="database",
            name="PostgreSQL",
            status="healthy",
            message="Database connection is healthy",
            latency_ms=latency,
        )
    except Exception as exc:
        return _component(
            key="database",
            name="PostgreSQL",
            status="error",
            message=f"Database check failed: {exc}",
            latency_ms=int((time.perf_counter() - started) * 1000),
        )


async def _check_redis(redis: Redis) -> dict:
    started = time.perf_counter()
    try:
        await redis.ping()
        latency = int((time.perf_counter() - started) * 1000)
        details: dict = {}
        try:
            info = await redis.info("memory")
            if isinstance(info, dict):
                details["used_memory_human"] = info.get("used_memory_human")
        except Exception:
            pass
        return _component(
            key="redis",
            name="Redis",
            status="healthy",
            message="Redis connection is healthy",
            latency_ms=latency,
            details=details,
        )
    except Exception as exc:
        return _component(
            key="redis",
            name="Redis",
            status="error",
            message=f"Redis check failed: {exc}",
            latency_ms=int((time.perf_counter() - started) * 1000),
        )


def _inspect_workers() -> dict | None:
    try:
        inspector = celery_app.control.inspect(timeout=1.5)
        return inspector.ping()
    except Exception:
        return None


async def _check_celery_workers() -> dict:
    started = time.perf_counter()
    workers = await asyncio.to_thread(_inspect_workers)
    latency = int((time.perf_counter() - started) * 1000)
    names = sorted(workers.keys()) if isinstance(workers, dict) else []
    if names:
        return _component(
            key="celery_worker",
            name="Celery Worker",
            status="healthy",
            message=f"{len(names)} worker(s) responded to ping",
            latency_ms=latency,
            details={"workers": names},
        )
    return _component(
        key="celery_worker",
        name="Celery Worker",
        status="error",
        message="No Celery workers responded to ping",
        latency_ms=latency,
    )


async def _check_celery_beat(redis: Redis) -> dict:
    try:
        heartbeat = await redis.get(HEARTBEAT_KEY)
    except Exception as exc:
        return _component(
            key="celery_beat",
            name="Celery Beat / Scheduler",
            status="error",
            message=f"Could not read scheduler heartbeat: {exc}",
        )
    if not heartbeat:
        return _component(
            key="celery_beat",
            name="Celery Beat / Scheduler",
            status="warning",
            message="No scheduler heartbeat found; Celery Beat may be stopped",
        )
    try:
        parsed = datetime.fromisoformat(heartbeat.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        age_seconds = int((_now() - parsed).total_seconds())
    except ValueError:
        age_seconds = None
    status = "healthy" if age_seconds is None or age_seconds <= 120 else "warning"
    return _component(
        key="celery_beat",
        name="Celery Beat / Scheduler",
        status=status,
        message=(
            f"Last scheduler heartbeat {age_seconds}s ago"
            if age_seconds is not None
            else "Scheduler heartbeat present"
        ),
        details={"heartbeat": heartbeat, "age_seconds": age_seconds},
    )


async def _check_llm(session: AsyncSession) -> dict:
    since = _now() - timedelta(hours=24)
    last_usage = await session.scalar(select(func.max(LLMUsage.created_at)))
    failures = int(
        await session.scalar(
            select(func.count(AgentRun.id))
            .where(AgentRun.status == "failed")
            .where(AgentRun.created_at >= since)
        )
        or 0
    )
    configured_providers = [
        provider
        for provider in SUPPORTED_PROVIDERS
        if provider_is_configured(provider)
    ]
    provider_details = [
        {
            "id": provider,
            "configured": provider_is_configured(provider),
            "base_url": provider_base_url(provider),
        }
        for provider in SUPPORTED_PROVIDERS
    ]
    if not configured_providers:
        return _component(
            key="llm",
            name="LLM providers",
            status="error",
            message=(
                "No LLM provider API key is configured "
                "(DEEPSEEK_API_KEY or OPENCODE_API_KEY)"
            ),
            details={
                "api_key_configured": False,
                "providers": provider_details,
            },
        )
    status = "warning" if failures else "healthy"
    return _component(
        key="llm",
        name="LLM providers",
        status=status,
        message=(
            f"{failures} failed agent run(s) in the last 24h"
            if failures
            else f"Configured: {', '.join(configured_providers)}; no failed agent runs in the last 24h"
        ),
        details={
            "api_key_configured": True,
            "configured_providers": configured_providers,
            "providers": provider_details,
            "last_llm_request_at": _iso(last_usage),
            "failed_agent_runs_24h": failures,
        },
    )


def _disk_usage() -> dict:
    usage = shutil.disk_usage("/")
    used_percent = round(usage.used / usage.total * 100, 2) if usage.total else 0.0
    return {
        "total_gb": round(usage.total / (1024**3), 2),
        "used_gb": round(usage.used / (1024**3), 2),
        "free_gb": round(usage.free / (1024**3), 2),
        "used_percent": used_percent,
    }


async def _check_storage() -> dict:
    try:
        details = await asyncio.to_thread(_disk_usage)
        used = details["used_percent"]
        status = "healthy" if used < 80 else "warning" if used < 90 else "error"
        return _component(
            key="storage",
            name="Disk Storage",
            status=status,
            message=f"{used}% disk used on the API container",
            details=details,
        )
    except Exception as exc:
        return _component(
            key="storage",
            name="Disk Storage",
            status="warning",
            message=f"Could not inspect disk usage: {exc}",
        )


async def _check_frontend() -> dict:
    url = settings.frontend_internal_url.rstrip("/") + "/"
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=2.0, follow_redirects=True) as client:
            response = await client.get(url)
        latency = int((time.perf_counter() - started) * 1000)
        status = "healthy" if response.status_code < 400 else "warning"
        return _component(
            key="frontend",
            name="Frontend",
            status=status,
            message=f"Frontend responded with HTTP {response.status_code}",
            latency_ms=latency,
            details={"url": url, "status_code": response.status_code},
        )
    except Exception as exc:
        return _component(
            key="frontend",
            name="Frontend",
            status="error",
            message=f"Frontend check failed: {exc}",
            latency_ms=int((time.perf_counter() - started) * 1000),
            details={"url": url},
        )


async def get_system_health(session: AsyncSession, redis: Redis) -> dict:
    database = await _check_database(session)
    llm = await _check_llm(session)
    redis_check, workers, beat, storage, frontend = await asyncio.gather(
        _check_redis(redis),
        _check_celery_workers(),
        _check_celery_beat(redis),
        _check_storage(),
        _check_frontend(),
    )
    components = [database, redis_check, workers, beat, llm, storage, frontend]
    worst = max(
        (item["status"] for item in components),
        key=lambda status: STATUS_ORDER.get(status, 1),
    )
    overall = (
        "healthy"
        if worst == "healthy"
        else "degraded"
        if worst == "warning"
        else "unhealthy"
    )
    return {
        "status": overall,
        "checked_at": _iso(_now()),
        "environment": settings.app_env,
        "components": list(components),
    }
