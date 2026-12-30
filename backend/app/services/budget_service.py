from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.factory import estimate_usage_cost
from app.core.exceptions import BudgetExceededError, ConcurrencyLimitError
from app.core.llm_config import SUPPORTED_PROVIDERS, provider_is_configured
from app.models import Agent, AgentRun, LLMUsage
from app.services.settings_service import get_effective_settings


def _utc_day_start(now: datetime | None = None) -> datetime:
    now = now or datetime.now(timezone.utc)
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def _utc_month_start(now: datetime | None = None) -> datetime:
    now = now or datetime.now(timezone.utc)
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


async def get_budget_status(session: AsyncSession) -> dict:
    now = datetime.now(timezone.utc)
    day_start = _utc_day_start(now)
    month_start = _utc_month_start(now)

    daily_spent = await session.scalar(
        select(func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0)).where(
            LLMUsage.created_at >= day_start
        )
    )
    monthly_spent = await session.scalar(
        select(func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0)).where(
            LLMUsage.created_at >= month_start
        )
    )
    running_agents = await session.scalar(
        select(func.count(AgentRun.id)).where(AgentRun.status == "running")
    )
    daily_spent = float(daily_spent or 0.0)
    monthly_spent = float(monthly_spent or 0.0)
    running_agents = int(running_agents or 0)
    limits = await get_effective_settings(session)

    daily_limit = limits["max_daily_llm_budget_usd"]
    monthly_limit = limits["max_monthly_llm_budget_usd"]
    daily_exceeded = daily_spent >= daily_limit
    monthly_exceeded = monthly_spent >= monthly_limit
    configured_providers = [
        provider for provider in SUPPORTED_PROVIDERS if provider_is_configured(provider)
    ]

    return {
        "provider": configured_providers[0] if configured_providers else "deepseek",
        "api_key_configured": bool(configured_providers),
        "configured_providers": configured_providers,
        "daily_limit_usd": daily_limit,
        "daily_spent_usd": round(daily_spent, 6),
        "daily_remaining_usd": round(max(0.0, daily_limit - daily_spent), 6),
        "monthly_limit_usd": monthly_limit,
        "monthly_spent_usd": round(monthly_spent, 6),
        "monthly_remaining_usd": round(max(0.0, monthly_limit - monthly_spent), 6),
        "daily_exceeded": daily_exceeded,
        "monthly_exceeded": monthly_exceeded,
        "budget_exceeded": daily_exceeded or monthly_exceeded,
        "running_agent_runs": running_agents,
        "max_concurrent_agent_runs": limits["max_concurrent_agent_runs"],
        "max_agent_retries": limits["max_agent_retries"],
        "max_research_sources": limits["max_research_sources"],
        "max_articles_per_day": limits["max_articles_per_day"],
    }


async def check_budget(session: AsyncSession) -> dict:
    status = await get_budget_status(session)
    if not status["api_key_configured"]:
        raise BudgetExceededError(
            "No LLM provider API key is configured "
            "(DEEPSEEK_API_KEY or OPENCODE_API_KEY)"
        )
    if status["daily_exceeded"]:
        raise BudgetExceededError(
            "Daily LLM budget limit reached "
            f"(${status['daily_spent_usd']:.4f} / ${status['daily_limit_usd']:.2f})"
        )
    if status["monthly_exceeded"]:
        raise BudgetExceededError(
            "Monthly LLM budget limit reached "
            f"(${status['monthly_spent_usd']:.4f} / ${status['monthly_limit_usd']:.2f})"
        )
    return status


async def check_concurrency(session: AsyncSession) -> None:
    running = await session.scalar(
        select(func.count(AgentRun.id)).where(AgentRun.status == "running")
    )
    limits = await get_effective_settings(session)
    max_runs = limits["max_concurrent_agent_runs"]
    if int(running or 0) >= max_runs:
        raise ConcurrencyLimitError(
            "Maximum concurrent agent runs reached "
            f"({max_runs})"
        )


async def record_llm_usage(
    session: AsyncSession,
    *,
    agent_run_id: UUID | None,
    provider: str,
    model: str,
    input_tokens: int,
    output_tokens: int,
    estimated_cost_usd: float | None = None,
    duration_ms: int | None = None,
) -> LLMUsage:
    cost = (
        estimated_cost_usd
        if estimated_cost_usd is not None
        else estimate_usage_cost(
            model, input_tokens, output_tokens, provider=provider
        )
    )
    usage = LLMUsage(
        agent_run_id=agent_run_id,
        provider=provider,
        model=model,
        input_tokens=max(0, int(input_tokens)),
        output_tokens=max(0, int(output_tokens)),
        estimated_cost_usd=cost,
        duration_ms=duration_ms,
    )
    session.add(usage)
    await session.flush()
    return usage


async def get_usage_summary(session: AsyncSession, limit: int = 50) -> list[dict]:
    statement = (
        select(
            Agent.name.label("agent_name"),
            LLMUsage.provider,
            LLMUsage.model,
            func.count(LLMUsage.id).label("requests"),
            func.coalesce(func.sum(LLMUsage.input_tokens), 0).label("input_tokens"),
            func.coalesce(func.sum(LLMUsage.output_tokens), 0).label("output_tokens"),
            func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0).label(
                "estimated_cost_usd"
            ),
            func.coalesce(func.sum(LLMUsage.duration_ms), 0).label("duration_ms"),
        )
        .select_from(LLMUsage)
        .outerjoin(AgentRun, AgentRun.id == LLMUsage.agent_run_id)
        .outerjoin(Agent, Agent.id == AgentRun.agent_id)
        .group_by(Agent.name, LLMUsage.provider, LLMUsage.model)
        .order_by(func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0).desc())
        .limit(limit)
    )
    rows = (await session.execute(statement)).all()
    return [
        {
            "agent_name": row.agent_name,
            "provider": row.provider,
            "model": row.model,
            "requests": int(row.requests or 0),
            "input_tokens": int(row.input_tokens or 0),
            "output_tokens": int(row.output_tokens or 0),
            "estimated_cost_usd": round(float(row.estimated_cost_usd or 0.0), 6),
            "duration_ms": int(row.duration_ms or 0),
        }
        for row in rows
    ]
