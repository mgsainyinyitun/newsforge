from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.celery_app import celery_app
from app.models import ScheduledJobConfig, SystemEvent

DEFAULT_JOBS: list[dict] = [
    {
        "job_name": "rss_ingestion",
        "task_name": "app.tasks.ingestion_tasks.collect_all_news",
        "description": "Collect RSS/Atom feeds from all active sources",
        "interval_minutes": 30,
    },
    {
        "job_name": "story_discovery",
        "task_name": "app.tasks.editorial_tasks.discover_story_candidates",
        "description": "Group recent news items into candidate stories",
        "interval_minutes": 30,
    },
    {
        "job_name": "story_selection",
        "task_name": "app.tasks.editorial_tasks.select_and_start_stories",
        "description": "Select eligible stories and start editorial pipelines",
        "interval_minutes": 60,
    },
    {
        "job_name": "video_generation",
        "task_name": "app.tasks.video_tasks.scheduled_video_generation",
        "description": (
            "Select published articles without videos, choose SHORT or LONG, "
            "and run script, storyboard, narration, final render and auto-publish"
        ),
        "interval_minutes": 180,
    },
]

ALLOWED_JOB_TASKS = {job["task_name"] for job in DEFAULT_JOBS}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


async def ensure_default_jobs(session: AsyncSession) -> list[ScheduledJobConfig]:
    existing = {
        row.job_name: row
        for row in (await session.execute(select(ScheduledJobConfig))).scalars().all()
    }
    now = utcnow()
    for spec in DEFAULT_JOBS:
        if spec["job_name"] in existing:
            continue
        job = ScheduledJobConfig(
            job_name=spec["job_name"],
            task_name=spec["task_name"],
            description=spec["description"],
            interval_minutes=spec["interval_minutes"],
            enabled=True,
            next_run_at=now + timedelta(minutes=spec["interval_minutes"]),
        )
        session.add(job)
        existing[spec["job_name"]] = job
    await session.flush()
    return sorted(existing.values(), key=lambda row: row.job_name)


def serialize_job(job: ScheduledJobConfig) -> dict:
    return {
        "id": str(job.id),
        "job_name": job.job_name,
        "task_name": job.task_name,
        "description": job.description,
        "interval_minutes": job.interval_minutes,
        "enabled": job.enabled,
        "last_run_at": job.last_run_at,
        "last_status": job.last_status,
        "last_error": job.last_error,
        "last_task_id": job.last_task_id,
        "next_run_at": job.next_run_at,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
    }


async def record_job_outcome(
    session: AsyncSession,
    *,
    task_name: str,
    task_id: str | None,
    status: str,
    message: str,
    details: dict | None = None,
    error: str | None = None,
) -> ScheduledJobConfig | None:
    job = await session.scalar(
        select(ScheduledJobConfig).where(ScheduledJobConfig.task_name == task_name)
    )
    now = utcnow()
    if job is not None:
        job.last_status = status
        job.last_error = error
        job.updated_at = now
    job_name = job.job_name if job is not None else next(
        (spec["job_name"] for spec in DEFAULT_JOBS if spec["task_name"] == task_name),
        task_name,
    )
    severity = "error" if status == "failed" else "warning" if status == "skipped" else "info"
    event_details = dict(details or {})
    event_details.update(
        {
            "job_name": job_name,
            "task_name": task_name,
            "task_id": task_id,
        }
    )
    session.add(
        SystemEvent(
            event_type=f"scheduler.job_{status}",
            severity=severity,
            source="scheduler",
            message=message[:4000],
            details=event_details,
            entity_type="scheduled_job",
            entity_id=job_name,
        )
    )
    await session.flush()
    return job


async def update_job(
    session: AsyncSession,
    *,
    job_name: str,
    enabled: bool | None = None,
    interval_minutes: int | None = None,
    actor: str | None = None,
) -> ScheduledJobConfig | None:
    job = await session.scalar(
        select(ScheduledJobConfig).where(ScheduledJobConfig.job_name == job_name)
    )
    if job is None:
        return None
    if interval_minutes is not None:
        if interval_minutes < 1 or interval_minutes > 1440:
            raise ValueError("interval_minutes must be between 1 and 1440")
        job.interval_minutes = interval_minutes
        job.next_run_at = utcnow() + timedelta(minutes=interval_minutes)
    if enabled is not None:
        job.enabled = enabled
        if enabled and job.next_run_at is None:
            job.next_run_at = utcnow() + timedelta(minutes=job.interval_minutes)
    job.updated_at = utcnow()
    session.add(
        SystemEvent(
            event_type="scheduler.job_updated",
            severity="info",
            source="scheduler",
            message=f"Scheduler job '{job_name}' updated",
            details={
                "enabled": job.enabled,
                "interval_minutes": job.interval_minutes,
                "actor": actor,
            },
            entity_type="scheduled_job",
            entity_id=job.job_name,
        )
    )
    await session.flush()
    return job


async def run_job_now(
    session: AsyncSession,
    *,
    job_name: str,
    actor: str | None = None,
) -> dict | None:
    job = await session.scalar(
        select(ScheduledJobConfig).where(ScheduledJobConfig.job_name == job_name)
    )
    if job is None:
        return None
    if job.task_name not in ALLOWED_JOB_TASKS:
        raise ValueError("Job task is not allowed")
    result = celery_app.send_task(job.task_name)
    now = utcnow()
    job.last_run_at = now
    job.last_status = "queued"
    job.last_task_id = result.id
    job.last_error = None
    job.next_run_at = now + timedelta(minutes=job.interval_minutes)
    job.updated_at = now
    session.add(
        SystemEvent(
            event_type="scheduler.job_queued",
            severity="info",
            source="scheduler",
            message=f"Scheduler job '{job.job_name}' queued manually",
            details={"task_id": result.id, "actor": actor, "manual": True},
            entity_type="scheduled_job",
            entity_id=job.job_name,
        )
    )
    await session.flush()
    return {"job": serialize_job(job), "task_id": result.id, "status": "queued"}


async def run_due_jobs(session: AsyncSession, *, now: datetime | None = None) -> list[dict]:
    now = now or utcnow()
    await ensure_default_jobs(session)
    jobs = (
        await session.execute(
            select(ScheduledJobConfig)
            .where(ScheduledJobConfig.enabled.is_(True))
            .where(
                (ScheduledJobConfig.next_run_at.is_(None))
                | (ScheduledJobConfig.next_run_at <= now)
            )
            .with_for_update(skip_locked=True)
        )
    ).scalars().all()

    queued: list[dict] = []
    for job in jobs:
        if job.task_name not in ALLOWED_JOB_TASKS:
            job.last_status = "error"
            job.last_error = "Task is not allowed"
            job.next_run_at = now + timedelta(minutes=job.interval_minutes)
            continue
        try:
            result = celery_app.send_task(job.task_name)
        except Exception as exc:
            job.last_status = "error"
            job.last_error = str(exc)[:2000]
            job.last_run_at = now
            job.next_run_at = now + timedelta(minutes=job.interval_minutes)
            session.add(
                SystemEvent(
                    event_type="scheduler.job_enqueue_failed",
                    severity="error",
                    source="scheduler",
                    message=f"Failed to enqueue '{job.job_name}': {exc}",
                    details={"job_name": job.job_name, "error": str(exc)[:2000]},
                    entity_type="scheduled_job",
                    entity_id=job.job_name,
                )
            )
            continue

        job.last_run_at = now
        job.last_status = "queued"
        job.last_task_id = result.id
        job.last_error = None
        job.next_run_at = now + timedelta(minutes=job.interval_minutes)
        job.updated_at = now
        session.add(
            SystemEvent(
                event_type="scheduler.job_queued",
                severity="info",
                source="scheduler",
                message=f"Scheduler job '{job.job_name}' queued",
                details={"task_id": result.id, "manual": False},
                entity_type="scheduled_job",
                entity_id=job.job_name,
            )
        )
        queued.append({"job_name": job.job_name, "task_id": result.id})

    await session.flush()
    return queued


async def list_job_executions(session: AsyncSession, limit: int = 50) -> list[dict]:
    events = (
        await session.execute(
            select(SystemEvent)
            .where(SystemEvent.source == "scheduler")
            .order_by(SystemEvent.created_at.desc())
            .limit(limit)
        )
    ).scalars().all()
    return [
        {
            "id": str(event.id),
            "event_type": event.event_type,
            "severity": event.severity,
            "message": event.message,
            "details": event.details or {},
            "created_at": event.created_at,
        }
        for event in events
    ]
