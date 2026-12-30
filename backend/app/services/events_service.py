from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Agent,
    AgentEvent,
    AgentRun,
    AuditLog,
    IngestionRun,
    Story,
    SystemEvent,
    WorkflowTransition,
)

FAILURE_STATES = {"failed", "rejected", "needs_revision", "on_hold"}


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


async def _collect_events(
    session: AsyncSession,
    *,
    since: datetime | None,
    sources: set[str] | None,
    severity: str | None,
    per_source_limit: int,
) -> list[dict]:
    events: list[dict] = []

    def wanted(source: str) -> bool:
        return sources is None or source in sources

    if wanted("system"):
        stmt = select(SystemEvent).order_by(SystemEvent.created_at.desc()).limit(per_source_limit)
        if since is not None:
            stmt = stmt.where(SystemEvent.created_at > since)
        for row in (await session.execute(stmt)).scalars().all():
            events.append(
                {
                    "id": str(row.id),
                    "kind": "system",
                    "event_type": row.event_type,
                    "severity": row.severity,
                    "source": row.source,
                    "message": row.message,
                    "details": row.details or {},
                    "created_at": row.created_at,
                    "entity_type": row.entity_type,
                    "entity_id": row.entity_id,
                }
            )

    if wanted("agent"):
        stmt = (
            select(AgentEvent, Agent.name, AgentRun.story_id)
            .outerjoin(AgentRun, AgentRun.id == AgentEvent.agent_run_id)
            .outerjoin(Agent, Agent.id == AgentRun.agent_id)
            .order_by(AgentEvent.created_at.desc())
            .limit(per_source_limit)
        )
        if since is not None:
            stmt = stmt.where(AgentEvent.created_at > since)
        for row, agent_name, story_id in (await session.execute(stmt)).all():
            severity_value = "error" if row.event_type.endswith("failed") else "info"
            events.append(
                {
                    "id": str(row.id),
                    "kind": "agent",
                    "event_type": row.event_type,
                    "severity": severity_value,
                    "source": "agent",
                    "message": row.message,
                    "details": row.details or {},
                    "created_at": row.created_at,
                    "entity_type": "agent_run",
                    "entity_id": str(row.agent_run_id) if row.agent_run_id else None,
                    "agent_name": agent_name,
                    "story_id": str(story_id) if story_id else None,
                }
            )

    if wanted("workflow"):
        stmt = (
            select(WorkflowTransition, Story.headline)
            .outerjoin(Story, Story.id == WorkflowTransition.story_id)
            .order_by(WorkflowTransition.created_at.desc())
            .limit(per_source_limit)
        )
        if since is not None:
            stmt = stmt.where(WorkflowTransition.created_at > since)
        for row, headline in (await session.execute(stmt)).all():
            severity_value = "warning" if row.to_state in FAILURE_STATES else "info"
            label = headline or "Story"
            events.append(
                {
                    "id": str(row.id),
                    "kind": "workflow",
                    "event_type": "workflow.state_changed",
                    "severity": severity_value,
                    "source": "workflow",
                    "message": f"{label}: {row.from_state or 'new'} -> {row.to_state}",
                    "details": {
                        "story_id": str(row.story_id) if row.story_id else None,
                        "article_id": str(row.article_id) if row.article_id else None,
                        "from_state": row.from_state,
                        "to_state": row.to_state,
                        "actor_type": row.actor_type,
                        "actor_id": row.actor_id,
                        "reason": row.reason,
                        **(row.details or {}),
                    },
                    "created_at": row.created_at,
                    "entity_type": "story",
                    "entity_id": str(row.story_id) if row.story_id else None,
                    "story_id": str(row.story_id) if row.story_id else None,
                }
            )

    if wanted("audit"):
        stmt = select(AuditLog).order_by(AuditLog.created_at.desc()).limit(per_source_limit)
        if since is not None:
            stmt = stmt.where(AuditLog.created_at > since)
        for row in (await session.execute(stmt)).scalars().all():
            lower_action = (row.action or "").lower()
            severity_value = (
                "warning"
                if any(token in lower_action for token in ("fail", "denied", "reject"))
                else "info"
            )
            actor = row.actor_id or row.actor_type
            events.append(
                {
                    "id": str(row.id),
                    "kind": "audit",
                    "event_type": row.action,
                    "severity": severity_value,
                    "source": "admin",
                    "message": f"{row.actor_type} {actor} performed {row.action}",
                    "details": {
                        "actor_type": row.actor_type,
                        "actor_id": row.actor_id,
                        "entity_type": row.entity_type,
                        "entity_id": row.entity_id,
                        **(row.details or {}),
                    },
                    "created_at": row.created_at,
                    "entity_type": row.entity_type,
                    "entity_id": row.entity_id,
                }
            )

    if wanted("ingestion"):
        stmt = (
            select(IngestionRun)
            .order_by(
                func.coalesce(IngestionRun.finished_at, IngestionRun.started_at).desc()
            )
            .limit(per_source_limit)
        )
        if since is not None:
            stmt = stmt.where(
                func.coalesce(IngestionRun.finished_at, IngestionRun.started_at) > since
            )
        for row in (await session.execute(stmt)).scalars().all():
            created = row.finished_at or row.started_at
            severity_value = (
                "error"
                if row.status == "failed"
                else "warning"
                if row.status == "partial"
                else "info"
            )
            events.append(
                {
                    "id": str(row.id),
                    "kind": "ingestion",
                    "event_type": f"ingestion.{row.status}",
                    "severity": severity_value,
                    "source": "ingestion",
                    "message": (
                        f"Ingestion {row.status}: fetched {row.fetched_count}, "
                        f"inserted {row.inserted_count}, duplicates {row.duplicate_count}, "
                        f"errors {row.error_count}"
                    ),
                    "details": {
                        "source_id": str(row.source_id) if row.source_id else None,
                        "task_id": row.task_id,
                        "status": row.status,
                        "fetched": row.fetched_count,
                        "inserted": row.inserted_count,
                        "duplicates": row.duplicate_count,
                        "errors": row.error_count,
                        "error_message": row.error_message,
                    },
                    "created_at": created,
                    "entity_type": "ingestion_run",
                    "entity_id": str(row.id),
                }
            )

    if severity:
        events = [event for event in events if event["severity"] == severity]
    return events


def _serialize(event: dict) -> dict:
    data = dict(event)
    data["created_at"] = _iso(event.get("created_at"))
    return data


async def list_events(
    session: AsyncSession,
    *,
    limit: int = 100,
    since: datetime | None = None,
    sources: set[str] | None = None,
    severity: str | None = None,
) -> list[dict]:
    events = await _collect_events(
        session,
        since=since,
        sources=sources,
        severity=severity,
        per_source_limit=max(limit, 50),
    )
    events.sort(key=lambda item: item.get("created_at") or datetime.min, reverse=True)
    return [_serialize(event) for event in events[:limit]]


async def events_since(
    session: AsyncSession,
    *,
    since: datetime,
    limit: int = 100,
) -> list[dict]:
    events = await _collect_events(
        session,
        since=since,
        sources=None,
        severity=None,
        per_source_limit=max(limit, 50),
    )
    events.sort(key=lambda item: item.get("created_at") or datetime.min)
    return [_serialize(event) for event in events[:limit]]
