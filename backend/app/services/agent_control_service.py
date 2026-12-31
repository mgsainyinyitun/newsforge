from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.factory import AGENT_DESCRIPTIONS, default_model_for_task
from app.core.exceptions import AgentControlError
from app.models import Agent, AgentControlState

AGENT_SEEDS: list[tuple[str, str, str]] = [
    ("researcher", "News Researcher", "research"),
    ("fact_checker", "Fact Checker", "fact_check"),
    ("journalist", "Journalist", "writing"),
    ("editorial_qa", "Editorial QA Reviewer", "editorial_qa"),
    ("seo", "SEO Agent", "seo"),
    ("editor_in_chief", "Editor-in-Chief / Orchestrator", "editor_in_chief"),
    ("video_scriptwriter", "Video Scriptwriter", "video_script"),
    ("storyboard_director", "Storyboard Director", "video_storyboard"),
    ("video_editor", "Video Editor / Animation Director", "video_edit"),
]

AGENT_TASK_TYPES = {name: task for name, _role, task in AGENT_SEEDS}


async def ensure_default_agents(session: AsyncSession) -> list[Agent]:
    existing = {
        agent.name: agent
        for agent in (await session.execute(select(Agent))).scalars().all()
    }
    for name, role, task_type in AGENT_SEEDS:
        agent = existing.get(name)
        if agent is None:
            agent = Agent(
                name=name,
                role=role,
                description=AGENT_DESCRIPTIONS.get(name),
                provider="deepseek",
                model=default_model_for_task(task_type),
                is_active=True,
            )
            session.add(agent)
            existing[name] = agent
        else:
            if not agent.role:
                agent.role = role
            if not agent.description:
                agent.description = AGENT_DESCRIPTIONS.get(name)
            if not agent.provider:
                agent.provider = "deepseek"
            if not agent.model:
                agent.model = default_model_for_task(task_type)
    await session.flush()
    return sorted(existing.values(), key=lambda item: item.name)


async def get_or_create_control_state(
    session: AsyncSession,
    agent: Agent,
) -> AgentControlState:
    state = await session.scalar(
        select(AgentControlState).where(AgentControlState.agent_id == agent.id)
    )
    if state is None:
        state = AgentControlState(agent_id=agent.id, is_paused=False)
        session.add(state)
        await session.flush()
    return state


async def check_agent_available(session: AsyncSession, agent: Agent) -> None:
    if not agent.is_active:
        raise AgentControlError(
            f"Agent '{agent.name}' is disabled for new work"
        )
    state = await session.scalar(
        select(AgentControlState).where(AgentControlState.agent_id == agent.id)
    )
    if state is not None and state.is_paused:
        reason = state.paused_reason or "Paused by administrator"
        raise AgentControlError(
            f"Agent '{agent.name}' is paused for new work: {reason}"
        )


async def set_agent_paused(
    session: AsyncSession,
    agent: Agent,
    *,
    paused: bool,
    actor: str | None,
    reason: str | None = None,
) -> AgentControlState:
    state = await get_or_create_control_state(session, agent)
    state.is_paused = paused
    if paused:
        state.paused_reason = reason or "Paused by administrator"
        state.paused_by = actor
    else:
        state.paused_reason = None
        state.paused_by = None
    state.updated_at = datetime.now(timezone.utc)
    await session.flush()
    return state


async def set_agent_active(
    session: AsyncSession,
    agent: Agent,
    *,
    is_active: bool,
) -> Agent:
    agent.is_active = is_active
    await session.flush()
    return agent


async def get_control_state_for_agents(
    session: AsyncSession,
    agent_ids: list[UUID],
) -> dict[UUID, AgentControlState]:
    if not agent_ids:
        return {}
    rows = (
        await session.execute(
            select(AgentControlState).where(
                AgentControlState.agent_id.in_(agent_ids)
            )
        )
    ).scalars().all()
    return {row.agent_id: row for row in rows}
