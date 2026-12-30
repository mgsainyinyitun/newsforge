import uuid
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AdminOperationError
from app.models import (
    Agent,
    AgentControlState,
    AgentEvent,
    AgentPrompt,
    AgentRun,
    AuditLog,
    LLMUsage,
    Story,
    SystemEvent,
)
from app.services.agent_control_service import (
    AGENT_TASK_TYPES,
    ensure_default_agents,
    get_control_state_for_agents,
)

TASK_STAGE_MAP = {
    "research": "researching",
    "fact_check": "fact_checking",
    "writing": "writing",
    "editorial_qa": "qa_review",
    "seo": "qa_review",
    "editor_in_chief": "qa_review",
}

RETRYABLE_STORY_STATES = {"failed", "on_hold", "needs_revision"}
BLOCKED_STORY_STATES = {
    "pending_approval",
    "approved",
    "published",
    "rejected",
    "archived",
}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _duration_ms(start: datetime | None, end: datetime | None) -> int | None:
    start = _as_utc(start)
    end = _as_utc(end)
    if start is None or end is None:
        return None
    return max(0, int((end - start).total_seconds() * 1000))


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def _output_summary(output: dict | None) -> dict:
    if not isinstance(output, dict):
        return {}
    summary: dict = {}
    for key in (
        "decision",
        "score",
        "risk_level",
        "summary",
        "model_name",
        "confidence",
        "title",
        "recommended_angle",
    ):
        if key in output and output[key] is not None:
            summary[key] = output[key]
    return summary


def _status_for(
    agent: Agent,
    control: AgentControlState | None,
    running_run: AgentRun | None,
) -> str:
    if running_run is not None:
        return "working"
    if control is not None and control.is_paused:
        return "paused"
    if not agent.is_active:
        return "disabled"
    return "idle"


def agent_summary(
    agent: Agent,
    control: AgentControlState | None,
    *,
    running_run: AgentRun | None,
    story_headline: str | None,
) -> dict:
    return {
        "id": str(agent.id),
        "name": agent.name,
        "role": agent.role,
        "description": agent.description,
        "provider": agent.provider,
        "model": agent.model,
        "task_type": AGENT_TASK_TYPES.get(agent.name),
        "is_active": agent.is_active,
        "is_paused": bool(control.is_paused) if control else False,
        "paused_reason": control.paused_reason if control else None,
        "paused_by": control.paused_by if control else None,
        "control_updated_at": _iso(control.updated_at) if control else None,
        "status": _status_for(agent, control, running_run),
        "current_task": (
            {
                "run_id": str(running_run.id),
                "task_type": running_run.task_type,
                "story_id": str(running_run.story_id) if running_run.story_id else None,
                "story_headline": story_headline,
                "started_at": _iso(running_run.started_at or running_run.created_at),
            }
            if running_run is not None
            else None
        ),
    }


async def _running_runs(
    session: AsyncSession,
) -> tuple[dict[UUID, AgentRun], dict[UUID, str]]:
    rows = (
        await session.execute(
            select(AgentRun, Story.headline)
            .outerjoin(Story, Story.id == AgentRun.story_id)
            .where(AgentRun.status == "running")
            .order_by(AgentRun.started_at.asc())
        )
    ).all()
    runs: dict[UUID, AgentRun] = {}
    headlines: dict[UUID, str] = {}
    for run, headline in rows:
        runs.setdefault(run.agent_id, run)
        if headline:
            headlines.setdefault(run.agent_id, headline)
    return runs, headlines


async def list_agents_overview(session: AsyncSession) -> list[dict]:
    agents = await ensure_default_agents(session)
    agent_ids = [agent.id for agent in agents]
    controls = await get_control_state_for_agents(session, agent_ids)
    running_runs, headlines = await _running_runs(session)
    since = _utcnow() - timedelta(days=30)

    stats_rows = (
        await session.execute(
            select(
                AgentRun.agent_id,
                func.count(AgentRun.id),
                func.sum(case((AgentRun.status == "completed", 1), else_=0)),
                func.sum(case((AgentRun.status == "failed", 1), else_=0)),
                func.avg(
                    case(
                        (
                            AgentRun.status == "completed",
                            func.extract(
                                "epoch",
                                AgentRun.finished_at - AgentRun.started_at,
                            ),
                        ),
                        else_=None,
                    )
                ),
                func.max(AgentRun.started_at),
                func.max(
                    case(
                        (
                            AgentRun.status == "completed",
                            AgentRun.finished_at,
                        ),
                        else_=None,
                    )
                ),
            )
            .where(AgentRun.created_at >= since)
            .where(AgentRun.agent_id.in_(agent_ids))
            .group_by(AgentRun.agent_id)
        )
    ).all()
    stats = {row[0]: row for row in stats_rows}

    usage_rows = (
        await session.execute(
            select(
                AgentRun.agent_id,
                func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0),
                func.coalesce(func.sum(LLMUsage.input_tokens), 0),
                func.coalesce(func.sum(LLMUsage.output_tokens), 0),
                func.count(LLMUsage.id),
            )
            .join(AgentRun, AgentRun.id == LLMUsage.agent_run_id)
            .where(LLMUsage.created_at >= since)
            .where(AgentRun.agent_id.in_(agent_ids))
            .group_by(AgentRun.agent_id)
        )
    ).all()
    usage = {row[0]: row for row in usage_rows}

    latest_runs: dict[UUID, AgentRun] = {}
    for agent_id in agent_ids:
        run = await session.scalar(
            select(AgentRun)
            .where(AgentRun.agent_id == agent_id)
            .order_by(AgentRun.created_at.desc())
            .limit(1)
        )
        if run is not None:
            latest_runs[agent_id] = run

    story_ids = {
        run.story_id
        for run in list(latest_runs.values()) + list(running_runs.values())
        if run.story_id
    }
    story_map: dict[UUID, Story] = {}
    if story_ids:
        for story in (
            await session.execute(select(Story).where(Story.id.in_(story_ids)))
        ).scalars().all():
            story_map[story.id] = story

    result: list[dict] = []
    for agent in agents:
        control = controls.get(agent.id)
        running = running_runs.get(agent.id)
        data = agent_summary(
            agent,
            control,
            running_run=running,
            story_headline=headlines.get(agent.id),
        )
        stat = stats.get(agent.id)
        usage_row = usage.get(agent.id)
        latest = latest_runs.get(agent.id)
        latest_story = (
            story_map.get(latest.story_id)
            if latest is not None and latest.story_id
            else None
        )
        data.update(
            {
                "runs_total_30d": int(stat[1] or 0) if stat else 0,
                "runs_completed_30d": int(stat[2] or 0) if stat else 0,
                "runs_failed_30d": int(stat[3] or 0) if stat else 0,
                "avg_duration_ms_30d": (
                    round(float(stat[4]) * 1000) if stat and stat[4] is not None else None
                ),
                "last_run_at": _iso(stat[5]) if stat else None,
                "last_success_at": _iso(stat[6]) if stat else None,
                "tokens_30d": (
                    int(usage_row[2] or 0) + int(usage_row[3] or 0)
                    if usage_row
                    else 0
                ),
                "cost_usd_30d": round(float(usage_row[1] or 0.0), 6) if usage_row else 0.0,
                "latest_run": (
                    {
                        "id": str(latest.id),
                        "status": latest.status,
                        "task_type": latest.task_type,
                        "story_id": str(latest.story_id) if latest.story_id else None,
                        "story_headline": latest_story.headline
                        if latest_story is not None
                        else None,
                        "started_at": _iso(latest.started_at),
                        "finished_at": _iso(latest.finished_at),
                        "duration_ms": _duration_ms(latest.started_at, latest.finished_at),
                        "error_message": latest.error_message,
                    }
                    if latest is not None
                    else None
                ),
            }
        )
        result.append(data)
    return result


async def get_agent(session: AsyncSession, agent_id: UUID) -> Agent | None:
    await ensure_default_agents(session)
    return await session.get(Agent, agent_id)


async def get_agent_detail(
    session: AsyncSession,
    agent_id: UUID,
    *,
    history_limit: int = 30,
) -> dict | None:
    agent = await get_agent(session, agent_id)
    if agent is None:
        return None
    controls = await get_control_state_for_agents(session, [agent.id])
    running_runs, headlines = await _running_runs(session)
    since = _utcnow() - timedelta(days=30)

    stat = (
        await session.execute(
            select(
                func.count(AgentRun.id),
                func.sum(case((AgentRun.status == "completed", 1), else_=0)),
                func.sum(case((AgentRun.status == "failed", 1), else_=0)),
                func.avg(
                    case(
                        (
                            AgentRun.status == "completed",
                            func.extract(
                                "epoch",
                                AgentRun.finished_at - AgentRun.started_at,
                            ),
                        ),
                        else_=None,
                    )
                ),
                func.max(AgentRun.started_at),
                func.max(
                    case(
                        (AgentRun.status == "completed", AgentRun.finished_at),
                        else_=None,
                    )
                ),
            )
            .where(AgentRun.created_at >= since)
            .where(AgentRun.agent_id == agent.id)
        )
    ).one()

    usage_row = (
        await session.execute(
            select(
                func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0),
                func.coalesce(func.sum(LLMUsage.input_tokens), 0),
                func.coalesce(func.sum(LLMUsage.output_tokens), 0),
                func.count(LLMUsage.id),
            )
            .join(AgentRun, AgentRun.id == LLMUsage.agent_run_id)
            .where(LLMUsage.created_at >= since)
            .where(AgentRun.agent_id == agent.id)
        )
    ).one()

    runs = (
        await session.execute(
            select(AgentRun, Story.headline)
            .outerjoin(Story, Story.id == AgentRun.story_id)
            .where(AgentRun.agent_id == agent.id)
            .order_by(AgentRun.created_at.desc())
            .limit(history_limit)
        )
    ).all()
    latest = runs[0][0] if runs else None
    latest_headline = runs[0][1] if runs else None

    failed_runs = (
        await session.execute(
            select(AgentRun, Story.headline)
            .outerjoin(Story, Story.id == AgentRun.story_id)
            .where(AgentRun.agent_id == agent.id)
            .where(AgentRun.status == "failed")
            .order_by(AgentRun.finished_at.desc(), AgentRun.created_at.desc())
            .limit(10)
        )
    ).all()

    events = (
        await session.execute(
            select(AgentEvent)
            .join(AgentRun, AgentRun.id == AgentEvent.agent_run_id)
            .where(AgentRun.agent_id == agent.id)
            .order_by(AgentEvent.created_at.desc())
            .limit(history_limit)
        )
    ).scalars().all()

    usage_by_model = (
        await session.execute(
            select(
                LLMUsage.provider,
                LLMUsage.model,
                func.count(LLMUsage.id),
                func.coalesce(func.sum(LLMUsage.input_tokens), 0),
                func.coalesce(func.sum(LLMUsage.output_tokens), 0),
                func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0),
            )
            .join(AgentRun, AgentRun.id == LLMUsage.agent_run_id)
            .where(LLMUsage.created_at >= since)
            .where(AgentRun.agent_id == agent.id)
            .group_by(LLMUsage.provider, LLMUsage.model)
            .order_by(func.coalesce(func.sum(LLMUsage.estimated_cost_usd), 0.0).desc())
        )
    ).all()

    prompt = await session.scalar(
        select(AgentPrompt)
        .where(AgentPrompt.agent_name == agent.name)
        .where(AgentPrompt.is_active.is_(True))
        .order_by(AgentPrompt.version.desc())
        .limit(1)
    )

    data = agent_summary(
        agent,
        controls.get(agent.id),
        running_run=running_runs.get(agent.id),
        story_headline=headlines.get(agent.id),
    )
    data.update(
        {
            "runs_total_30d": int(stat[0] or 0),
            "runs_completed_30d": int(stat[1] or 0),
            "runs_failed_30d": int(stat[2] or 0),
            "avg_duration_ms_30d": (
                round(float(stat[3]) * 1000) if stat[3] is not None else None
            ),
            "last_run_at": _iso(stat[4]),
            "last_success_at": _iso(stat[5]),
            "tokens_30d": int(usage_row[1] or 0) + int(usage_row[2] or 0),
            "cost_usd_30d": round(float(usage_row[0] or 0.0), 6),
            "requests_30d": int(usage_row[3] or 0),
            "latest_run": (
                {
                    "id": str(latest.id),
                    "status": latest.status,
                    "task_type": latest.task_type,
                    "story_id": str(latest.story_id) if latest.story_id else None,
                    "story_headline": latest_headline,
                    "started_at": _iso(latest.started_at),
                    "finished_at": _iso(latest.finished_at),
                    "duration_ms": _duration_ms(latest.started_at, latest.finished_at),
                    "error_message": latest.error_message,
                }
                if latest is not None
                else None
            ),
            "runs": [
                {
                    "id": str(run.id),
                    "status": run.status,
                    "task_type": run.task_type,
                    "story_id": str(run.story_id) if run.story_id else None,
                    "story_headline": headline,
                    "started_at": _iso(run.started_at),
                    "finished_at": _iso(run.finished_at),
                    "duration_ms": _duration_ms(run.started_at, run.finished_at),
                    "error_message": run.error_message,
                    "output_summary": _output_summary(run.output_data),
                    "retryable": run.status == "failed" and run.story_id is not None,
                }
                for run, headline in runs
            ],
            "failures": [
                {
                    "id": str(run.id),
                    "task_type": run.task_type,
                    "story_id": str(run.story_id) if run.story_id else None,
                    "story_headline": headline,
                    "started_at": _iso(run.started_at),
                    "finished_at": _iso(run.finished_at),
                    "error_message": run.error_message,
                    "retryable": run.story_id is not None,
                }
                for run, headline in failed_runs
            ],
            "events": [
                {
                    "id": str(event.id),
                    "run_id": str(event.agent_run_id) if event.agent_run_id else None,
                    "event_type": event.event_type,
                    "message": event.message,
                    "details": event.details or {},
                    "created_at": _iso(event.created_at),
                }
                for event in events
            ],
            "usage_by_model": [
                {
                    "provider": row[0],
                    "model": row[1],
                    "requests": int(row[2] or 0),
                    "input_tokens": int(row[3] or 0),
                    "output_tokens": int(row[4] or 0),
                    "cost_usd": round(float(row[5] or 0.0), 6),
                }
                for row in usage_by_model
            ],
            "prompt": (
                {
                    "id": str(prompt.id),
                    "version": prompt.version,
                    "prompt_text": prompt.prompt_text,
                    "is_active": prompt.is_active,
                    "created_by": prompt.created_by,
                    "created_at": _iso(prompt.created_at),
                }
                if prompt is not None
                else None
            ),
        }
    )
    return data


async def retry_agent_run(
    session: AsyncSession,
    *,
    run_id: UUID,
    actor: str | None,
) -> dict:
    run = await session.get(AgentRun, run_id)
    if run is None:
        raise AdminOperationError("Agent run not found")
    if run.status != "failed":
        raise AdminOperationError(
            f"Only failed agent runs can be retried (current: {run.status})"
        )
    if run.story_id is None:
        raise AdminOperationError("Agent run is not linked to a story")
    story = await session.get(Story, run.story_id)
    if story is None:
        raise AdminOperationError("Story for this agent run was not found")
    if story.status in BLOCKED_STORY_STATES:
        raise AdminOperationError(
            f"Story cannot be retried from state {story.status}"
        )

    stage = TASK_STAGE_MAP.get(run.task_type)
    if stage is None:
        metadata_stage = (story.metadata_json or {}).get("resume_stage")
        if isinstance(metadata_stage, str):
            stage = metadata_stage
    if stage is None:
        raise AdminOperationError(
            f"Agent task type '{run.task_type}' cannot be retried automatically"
        )

    task_id = str(uuid.uuid4())
    metadata = dict(story.metadata_json or {})
    metadata["resume_stage"] = stage
    metadata["resume_reason"] = f"Retry of failed agent run {run.id}"
    metadata["retried_from_run_id"] = str(run.id)
    metadata.pop("last_error", None)
    metadata.pop("hold_reason", None)
    story.metadata_json = metadata
    story.updated_at = _utcnow()

    session.add(
        AuditLog(
            actor_type="admin",
            actor_id=actor,
            action="agent_run.retry_requested",
            entity_type="agent_run",
            entity_id=str(run.id),
            details={
                "story_id": str(story.id),
                "stage": stage,
                "task_id": task_id,
            },
        )
    )
    session.add(
        SystemEvent(
            event_type="agent_run.retry_requested",
            severity="info",
            source="agent",
            message=(
                f"{actor} requested retry of failed run {run.id} "
                f"for story '{story.headline}'"
            ),
            details={
                "run_id": str(run.id),
                "story_id": str(story.id),
                "resume_stage": stage,
                "task_id": task_id,
            },
            entity_type="agent_run",
            entity_id=str(run.id),
        )
    )
    await session.flush()
    await session.commit()

    from app.tasks.editorial_tasks import run_story_pipeline_task

    try:
        run_story_pipeline_task.apply_async(args=[str(story.id)], task_id=task_id)
    except Exception as exc:
        session.add(
            SystemEvent(
                event_type="agent_run.retry_enqueue_failed",
                severity="error",
                source="agent",
                message=f"Failed to enqueue retry for story {story.id}: {exc}",
                details={"run_id": str(run.id), "error": str(exc)[:2000]},
                entity_type="agent_run",
                entity_id=str(run.id),
            )
        )
        await session.commit()
        raise AdminOperationError(
            f"Could not enqueue agent run retry: {exc}"
        ) from exc
    return {
        "run_id": str(run.id),
        "story_id": str(story.id),
        "stage": stage,
        "task_id": task_id,
        "status": "queued",
        "actor": actor,
    }
