from datetime import datetime
from uuid import UUID

from sqlalchemy import and_, func, or_, select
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
    until: datetime | None = None,
    before_at: datetime | None = None,
    before_id: UUID | None = None,
    sources: set[str] | None,
    severity: str | None,
    per_source_limit: int,
) -> list[dict]:
    events: list[dict] = []

    def wanted(source: str) -> bool:
        return sources is None or source in sources

    def with_time_filters(stmt, col, id_col):
        if since is not None:
            stmt = stmt.where(col >= since)
        if until is not None:
            stmt = stmt.where(col < until)
        if before_at is not None:
            condition = col < before_at
            if before_id is not None:
                condition = or_(
                    condition,
                    and_(col == before_at, id_col < before_id),
                )
            stmt = stmt.where(condition)
        return stmt.order_by(col.desc(), id_col.desc()).limit(per_source_limit)

    if wanted("system"):
        stmt = with_time_filters(
            select(SystemEvent), SystemEvent.created_at, SystemEvent.id
        )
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
        stmt = with_time_filters(
            select(AgentEvent, Agent.name, AgentRun.story_id)
            .outerjoin(AgentRun, AgentRun.id == AgentEvent.agent_run_id)
            .outerjoin(Agent, Agent.id == AgentRun.agent_id),
            AgentEvent.created_at,
            AgentEvent.id,
        )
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
        stmt = with_time_filters(
            select(WorkflowTransition, Story.headline).outerjoin(
                Story, Story.id == WorkflowTransition.story_id
            ),
            WorkflowTransition.created_at,
            WorkflowTransition.id,
        )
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

    if wanted("admin") or wanted("audit"):
        stmt = with_time_filters(select(AuditLog), AuditLog.created_at, AuditLog.id)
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
        stmt = with_time_filters(
            select(IngestionRun),
            func.coalesce(IngestionRun.finished_at, IngestionRun.started_at),
            IngestionRun.id,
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


def _event_sort_key(item: dict):
    return (
        item.get("created_at") is not None,
        item.get("created_at") or datetime.min,
        item.get("id") or "",
    )


async def list_events_page(
    session: AsyncSession,
    *,
    limit: int = 50,
    since: datetime | None = None,
    until: datetime | None = None,
    before_at: datetime | None = None,
    before_id: UUID | None = None,
    sources: set[str] | None = None,
    severity: str | None = None,
) -> tuple[list[dict], bool]:
    fetch_limit = max(1, int(limit)) + 1
    events = await _collect_events(
        session,
        since=since,
        until=until,
        before_at=before_at,
        before_id=before_id,
        sources=sources,
        severity=severity,
        per_source_limit=fetch_limit,
    )
    events.sort(key=_event_sort_key, reverse=True)
    has_more = len(events) > int(limit)
    return [_serialize(event) for event in events[: int(limit)]], has_more


async def list_events(
    session: AsyncSession,
    *,
    limit: int = 100,
    since: datetime | None = None,
    sources: set[str] | None = None,
    severity: str | None = None,
) -> list[dict]:
    items, _ = await list_events_page(
        session,
        limit=limit,
        since=since,
        sources=sources,
        severity=severity,
    )
    return items


async def events_since(
    session: AsyncSession,
    *,
    since: datetime,
    limit: int = 100,
) -> list[dict]:
    fetch_limit = max(1, int(limit)) + 1
    events = await _collect_events(
        session,
        since=since,
        sources=None,
        severity=None,
        per_source_limit=fetch_limit,
    )
    events.sort(key=_event_sort_key)
    return [_serialize(event) for event in events[:limit]]
