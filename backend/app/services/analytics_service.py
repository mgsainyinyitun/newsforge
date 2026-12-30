from datetime import datetime, timedelta, timezone

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Agent, AgentRun, Article, LLMUsage, Story
from app.services.budget_service import get_budget_status
from app.services.dashboard_service import resolve_date_range


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def _round(value, digits: int = 6) -> float:
    return round(float(value or 0.0), digits)


async def get_usage_analytics(
    session: AsyncSession,
    *,
    range_key: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> dict:
    key, start, end = resolve_date_range(range_key, date_from, date_to)
    usage_in_range = (LLMUsage.created_at >= start) & (LLMUsage.created_at <= end)

    totals = (
        await session.execute(
            select(
                func.count(LLMUsage.id),
                func.coalesce(func.sum(LLMUsage.input_tokens), 0),
                func.coalesce(func.sum(LLMUsage.output_tokens), 0),
                func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0),
                func.avg(LLMUsage.duration_ms),
            ).where(usage_in_range)
        )
    ).one()

    daily_rows = (
        await session.execute(
            select(
                func.date_trunc("day", LLMUsage.created_at).label("day"),
                func.count(LLMUsage.id),
                func.coalesce(func.sum(LLMUsage.input_tokens), 0),
                func.coalesce(func.sum(LLMUsage.output_tokens), 0),
                func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0),
            )
            .where(usage_in_range)
            .group_by("day")
            .order_by("day")
        )
    ).all()
    daily_map = {
        row.day.astimezone(timezone.utc).date().isoformat(): row for row in daily_rows
    }
    daily: list[dict] = []
    cursor = start.astimezone(timezone.utc).date()
    end_date = end.astimezone(timezone.utc).date()
    max_days = 120
    days_walked = 0
    while cursor <= end_date and days_walked < max_days:
        row = daily_map.get(cursor.isoformat())
        daily.append(
            {
                "date": cursor.isoformat(),
                "requests": int(row[1] or 0) if row else 0,
                "input_tokens": int(row[2] or 0) if row else 0,
                "output_tokens": int(row[3] or 0) if row else 0,
                "cost_usd": _round(row[4]) if row else 0.0,
            }
        )
        cursor += timedelta(days=1)
        days_walked += 1

    by_model_rows = (
        await session.execute(
            select(
                LLMUsage.provider,
                LLMUsage.model,
                func.count(LLMUsage.id),
                func.coalesce(func.sum(LLMUsage.input_tokens), 0),
                func.coalesce(func.sum(LLMUsage.output_tokens), 0),
                func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0),
            )
            .where(usage_in_range)
            .group_by(LLMUsage.provider, LLMUsage.model)
            .order_by(func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0).desc())
        )
    ).all()

    by_agent_rows = (
        await session.execute(
            select(
                Agent.name,
                func.count(LLMUsage.id),
                func.coalesce(func.sum(LLMUsage.input_tokens), 0),
                func.coalesce(func.sum(LLMUsage.output_tokens), 0),
                func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0),
            )
            .select_from(LLMUsage)
            .outerjoin(AgentRun, AgentRun.id == LLMUsage.agent_run_id)
            .outerjoin(Agent, Agent.id == AgentRun.agent_id)
            .where(usage_in_range)
            .group_by(Agent.name)
            .order_by(func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0).desc())
        )
    ).all()

    by_article_rows = (
        await session.execute(
            select(
                Article.id,
                Article.title,
                Story.id,
                Story.headline,
                func.count(LLMUsage.id),
                func.coalesce(
                    func.sum(LLMUsage.input_tokens + LLMUsage.output_tokens), 0
                ),
                func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0),
            )
            .select_from(LLMUsage)
            .join(AgentRun, AgentRun.id == LLMUsage.agent_run_id)
            .join(Story, Story.id == AgentRun.story_id)
            .outerjoin(Article, Article.story_id == Story.id)
            .where(usage_in_range)
            .group_by(Article.id, Article.title, Story.id, Story.headline)
            .order_by(func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0).desc())
            .limit(20)
        )
    ).all()

    run_totals = (
        await session.execute(
            select(
                func.count(AgentRun.id),
                func.coalesce(
                    func.sum(case((AgentRun.status == "failed", 1), else_=0)), 0
                ),
            )
            .where(AgentRun.created_at >= start)
            .where(AgentRun.created_at <= end)
        )
    ).one()

    failed_usage = (
        await session.execute(
            select(
                func.count(func.distinct(AgentRun.id)),
                func.count(LLMUsage.id),
                func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0),
            )
            .select_from(LLMUsage)
            .join(AgentRun, AgentRun.id == LLMUsage.agent_run_id)
            .where(AgentRun.status == "failed")
            .where(usage_in_range)
        )
    ).one()

    failed_runs_rows = (
        await session.execute(
            select(AgentRun, Agent.name, Story.headline)
            .outerjoin(Agent, Agent.id == AgentRun.agent_id)
            .outerjoin(Story, Story.id == AgentRun.story_id)
            .where(AgentRun.status == "failed")
            .where(AgentRun.created_at >= start)
            .where(AgentRun.created_at <= end)
            .order_by(AgentRun.finished_at.desc(), AgentRun.created_at.desc())
            .limit(10)
        )
    ).all()

    recent_rows = (
        await session.execute(
            select(LLMUsage, AgentRun, Agent.name, Story.headline)
            .outerjoin(AgentRun, AgentRun.id == LLMUsage.agent_run_id)
            .outerjoin(Agent, Agent.id == AgentRun.agent_id)
            .outerjoin(Story, Story.id == AgentRun.story_id)
            .where(usage_in_range)
            .order_by(LLMUsage.created_at.desc())
            .limit(50)
        )
    ).all()

    budget = await get_budget_status(session)
    total_runs = int(run_totals[0] or 0)
    failed_runs_count = int(run_totals[1] or 0)

    return {
        "range": {"key": key, "start": _iso(start), "end": _iso(end)},
        "budget": budget,
        "totals": {
            "requests": int(totals[0] or 0),
            "input_tokens": int(totals[1] or 0),
            "output_tokens": int(totals[2] or 0),
            "total_tokens": int(totals[1] or 0) + int(totals[2] or 0),
            "cost_usd": _round(totals[3]),
            "avg_duration_ms": (
                round(float(totals[4])) if totals[4] is not None else None
            ),
            "agent_runs": total_runs,
            "failed_agent_runs": failed_runs_count,
            "failed_requests": int(failed_usage[1] or 0),
            "failed_cost_usd": _round(failed_usage[2]),
            "failure_rate": (
                round(failed_runs_count / total_runs, 4) if total_runs else 0.0
            ),
        },
        "daily": daily,
        "by_agent": [
            {
                "agent_name": row[0] or "unknown",
                "requests": int(row[1] or 0),
                "input_tokens": int(row[2] or 0),
                "output_tokens": int(row[3] or 0),
                "total_tokens": int(row[2] or 0) + int(row[3] or 0),
                "cost_usd": _round(row[4]),
            }
            for row in by_agent_rows
        ],
        "by_model": [
            {
                "provider": row[0],
                "model": row[1],
                "requests": int(row[2] or 0),
                "input_tokens": int(row[3] or 0),
                "output_tokens": int(row[4] or 0),
                "total_tokens": int(row[3] or 0) + int(row[4] or 0),
                "cost_usd": _round(row[5]),
            }
            for row in by_model_rows
        ],
        "by_article": [
            {
                "article_id": str(row[0]) if row[0] else None,
                "title": row[1] or row[3] or "Untitled",
                "story_id": str(row[2]) if row[2] else None,
                "story_headline": row[3],
                "requests": int(row[4] or 0),
                "total_tokens": int(row[5] or 0),
                "cost_usd": _round(row[6]),
            }
            for row in by_article_rows
        ],
        "failed_runs": [
            {
                "id": str(run.id),
                "agent_name": agent_name,
                "task_type": run.task_type,
                "story_id": str(run.story_id) if run.story_id else None,
                "story_headline": headline,
                "error_message": run.error_message,
                "started_at": _iso(run.started_at),
                "finished_at": _iso(run.finished_at),
            }
            for run, agent_name, headline in failed_runs_rows
        ],
        "recent_requests": [
            {
                "id": str(usage.id),
                "provider": usage.provider,
                "model": usage.model,
                "agent_name": agent_name,
                "task_type": run.task_type if run is not None else None,
                "run_status": run.status if run is not None else None,
                "story_id": (
                    str(run.story_id) if run is not None and run.story_id else None
                ),
                "story_headline": headline,
                "input_tokens": usage.input_tokens,
                "output_tokens": usage.output_tokens,
                "cost_usd": _round(usage.estimated_cost_usd),
                "duration_ms": usage.duration_ms,
                "created_at": _iso(usage.created_at),
            }
            for usage, run, agent_name, headline in recent_rows
        ],
    }
