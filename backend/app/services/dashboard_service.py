from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    AgentRun,
    Article,
    IngestionRun,
    LLMUsage,
    Source,
    Story,
)
from app.services.agent_admin_service import list_agents_overview
from app.services.budget_service import get_budget_status
from app.services.events_service import list_events

ACTIVE_PIPELINE_STATES = {"researching", "fact_checking", "writing", "qa_review"}
ATTENTION_STATES = {"failed", "needs_revision", "on_hold"}

RANGE_KEYS = {"today", "7d", "30d", "custom"}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _day_start(now: datetime) -> datetime:
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def resolve_date_range(
    range_key: str | None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> tuple[str, datetime, datetime]:
    now = _utcnow()
    key = (range_key or "7d").strip().lower()
    if key not in RANGE_KEYS:
        key = "7d"

    if key == "today":
        start = _day_start(now)
        return key, start, now
    if key == "30d":
        return key, now - timedelta(days=30), now
    if key == "7d":
        return key, now - timedelta(days=7), now

    def parse(value: str | None, *, end: bool) -> datetime | None:
        if not value:
            return None
        raw = value.strip()
        try:
            parsed_date = date.fromisoformat(raw)
            moment = datetime.combine(
                parsed_date,
                time.max if end else time.min,
                tzinfo=timezone.utc,
            )
            return moment
        except ValueError:
            pass
        try:
            parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        except ValueError as exc:
            raise ValueError(f"Invalid date value: {value}") from exc
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed

    start = parse(date_from, end=False) or _day_start(now) - timedelta(days=6)
    end = parse(date_to, end=True) or now
    if start > end:
        raise ValueError("date_from must be before date_to")
    return "custom", start, end


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


async def get_overview(
    session: AsyncSession,
    *,
    range_key: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> dict:
    key, start, end = resolve_date_range(range_key, date_from, date_to)

    async def count(stmt) -> int:
        value = await session.scalar(stmt)
        return int(value or 0)

    published_articles = await count(
        select(func.count(Article.id))
        .where(Article.status == "published")
        .where(Article.published_at.is_not(None))
    )
    pending_approval = await count(
        select(func.count(Article.id)).where(Article.status == "pending_approval")
    )
    approved_ready = await count(
        select(func.count(Article.id)).where(Article.status == "approved")
    )
    in_progress = await count(
        select(func.count(Story.id)).where(Story.status.in_(ACTIVE_PIPELINE_STATES))
    )
    needs_attention = await count(
        select(func.count(Story.id)).where(Story.status.in_(ATTENTION_STATES))
    )
    total_articles = await count(select(func.count(Article.id)))
    total_stories = await count(select(func.count(Story.id)))
    published_stories = await count(
        select(func.count(Story.id)).where(Story.status == "published")
    )

    stories_discovered = await count(
        select(func.count(Story.id))
        .where(Story.discovered_at >= start)
        .where(Story.discovered_at <= end)
    )
    articles_created = await count(
        select(func.count(Article.id))
        .where(Article.created_at >= start)
        .where(Article.created_at <= end)
    )
    articles_published_range = await count(
        select(func.count(Article.id))
        .where(Article.published_at.is_not(None))
        .where(Article.published_at >= start)
        .where(Article.published_at <= end)
    )
    agent_run_totals = (
        await session.execute(
            select(
                func.count(AgentRun.id),
                func.coalesce(
                    func.sum(case((AgentRun.status == "failed", 1), else_=0)), 0
                ),
                func.coalesce(
                    func.sum(case((AgentRun.status == "completed", 1), else_=0)), 0
                ),
            )
            .where(AgentRun.created_at >= start)
            .where(AgentRun.created_at <= end)
        )
    ).one()
    usage_row = (
        await session.execute(
            select(
                func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0),
                func.coalesce(
                    func.sum(LLMUsage.input_tokens + LLMUsage.output_tokens), 0
                ),
                func.count(LLMUsage.id),
            )
            .where(LLMUsage.created_at >= start)
            .where(LLMUsage.created_at <= end)
        )
    ).one()

    ingestion_range = (
        await session.execute(
            select(
                func.count(IngestionRun.id),
                func.coalesce(func.sum(IngestionRun.fetched_count), 0),
                func.coalesce(func.sum(IngestionRun.inserted_count), 0),
                func.coalesce(func.sum(IngestionRun.error_count), 0),
                func.coalesce(
                    func.sum(case((IngestionRun.status == "failed", 1), else_=0)), 0
                ),
            )
            .where(IngestionRun.started_at >= start)
            .where(IngestionRun.started_at <= end)
        )
    ).one()
    recent_ingestion_rows = (
        await session.execute(
            select(IngestionRun, Source.name)
            .outerjoin(Source, Source.id == IngestionRun.source_id)
            .order_by(IngestionRun.started_at.desc())
            .limit(5)
        )
    ).all()
    last_ingestion = recent_ingestion_rows[0][0] if recent_ingestion_rows else None

    budget = await get_budget_status(session)
    agents = await list_agents_overview(session)
    recent_events = await list_events(session, limit=12)
    error_events = (await list_events(session, limit=25, severity="error"))[:5]

    return {
        "generated_at": _iso(_utcnow()),
        "range": {
            "key": key,
            "start": _iso(start),
            "end": _iso(end),
        },
        "stats": {
            "articles_published": published_articles,
            "articles_approved_awaiting_publication": approved_ready,
            "articles_pending_approval": pending_approval,
            "articles_total": total_articles,
            "stories_total": total_stories,
            "stories_published": published_stories,
            "stories_in_progress": in_progress,
            "stories_needing_attention": needs_attention,
            "agents_total": len(agents),
            "agents_working": sum(1 for a in agents if a["status"] == "working"),
            "agents_idle": sum(1 for a in agents if a["status"] == "idle"),
            "agents_paused": sum(1 for a in agents if a["status"] == "paused"),
            "agents_disabled": sum(1 for a in agents if a["status"] == "disabled"),
        },
        "range_stats": {
            "stories_discovered": stories_discovered,
            "articles_created": articles_created,
            "articles_published": articles_published_range,
            "agent_runs": int(agent_run_totals[0] or 0),
            "agent_runs_completed": int(agent_run_totals[2] or 0),
            "agent_runs_failed": int(agent_run_totals[1] or 0),
            "llm_requests": int(usage_row[2] or 0),
            "llm_tokens": int(usage_row[1] or 0),
            "llm_cost_usd": round(float(usage_row[0] or 0.0), 6),
            "ingestion_runs": int(ingestion_range[0] or 0),
            "ingestion_fetched": int(ingestion_range[1] or 0),
            "ingestion_inserted": int(ingestion_range[2] or 0),
            "ingestion_errors": int(ingestion_range[3] or 0),
            "ingestion_failed_runs": int(ingestion_range[4] or 0),
        },
        "budget": budget,
        "queue": {
            "running_agent_runs": budget["running_agent_runs"],
            "max_concurrent_agent_runs": budget["max_concurrent_agent_runs"],
        },
        "agents": [
            {
                "id": agent["id"],
                "name": agent["name"],
                "role": agent["role"],
                "status": agent["status"],
                "model": agent["model"],
                "task_type": agent["task_type"],
                "current_task": agent["current_task"],
                "last_run_at": agent["last_run_at"],
                "latest_run": agent["latest_run"],
                "runs_failed_30d": agent["runs_failed_30d"],
                "tokens_30d": agent["tokens_30d"],
                "cost_usd_30d": agent["cost_usd_30d"],
            }
            for agent in agents
        ],
        "ingestion": {
            "runs": int(ingestion_range[0] or 0),
            "fetched": int(ingestion_range[1] or 0),
            "inserted": int(ingestion_range[2] or 0),
            "errors": int(ingestion_range[3] or 0),
            "failed_runs": int(ingestion_range[4] or 0),
            "last_run_at": _iso(last_ingestion.started_at) if last_ingestion else None,
            "last_status": last_ingestion.status if last_ingestion else None,
            "recent": [
                {
                    "id": str(run.id),
                    "source_name": source_name,
                    "status": run.status,
                    "fetched_count": run.fetched_count,
                    "inserted_count": run.inserted_count,
                    "duplicate_count": run.duplicate_count,
                    "error_count": run.error_count,
                    "error_message": run.error_message,
                    "started_at": _iso(run.started_at),
                    "finished_at": _iso(run.finished_at),
                }
                for run, source_name in recent_ingestion_rows
            ],
        },
        "recent_events": recent_events[:12],
        "errors": error_events,
    }
