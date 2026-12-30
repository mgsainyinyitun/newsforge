import uuid
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AdminOperationError
from app.models import (
    Agent,
    AgentRun,
    Article,
    AuditLog,
    ClaimEvidence,
    FactCheckReport,
    RawNewsItem,
    ResearchReport,
    Source,
    Story,
    StoryClaim,
    StorySource,
    SystemEvent,
    WorkflowTransition,
)
from app.services.agent_control_service import ensure_default_agents
from app.services.approval_review_service import get_review_payload

STAGE_ORDER = [
    "discovered",
    "researching",
    "fact_checking",
    "writing",
    "qa_review",
    "pending_approval",
    "needs_revision",
    "approved",
    "on_hold",
    "failed",
    "published",
    "rejected",
    "archived",
]
ACTIVE_STATES = {"researching", "fact_checking", "writing", "qa_review"}
REVIEW_STATES = {"pending_approval", "needs_revision", "approved", "on_hold"}
TERMINAL_STATES = {"published", "rejected", "archived"}
RETRYABLE_STATES = {"failed", "on_hold", "needs_revision"}

TASK_STAGE_MAP = {
    "research": "researching",
    "fact_check": "fact_checking",
    "writing": "writing",
    "editorial_qa": "qa_review",
    "seo": "qa_review",
    "editor_in_chief": "qa_review",
}
VALID_RESUME_STAGES = set(TASK_STAGE_MAP.values())
ACTIVE_STUCK_HOURS = 2.0
REVIEW_STUCK_HOURS = 24.0


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _age_hours(value: datetime | None) -> float | None:
    value = _as_utc(value)
    if value is None:
        return None
    return round((_utcnow() - value).total_seconds() / 3600, 2)


def _stuck_for(state: str, updated_at: datetime | None) -> tuple[bool, float | None]:
    age = _age_hours(updated_at)
    if age is None:
        return False, None
    if state in ACTIVE_STATES:
        return age >= ACTIVE_STUCK_HOURS, age
    if state in REVIEW_STATES:
        return age >= REVIEW_STUCK_HOURS, age
    return False, age


async def _latest_article_map(
    session: AsyncSession, story_ids: list[UUID]
) -> dict[UUID, Article]:
    if not story_ids:
        return {}
    rows = (
        await session.execute(
            select(Article)
            .where(Article.story_id.in_(story_ids))
            .order_by(Article.created_at.desc())
        )
    ).scalars().all()
    latest: dict[UUID, Article] = {}
    for article in rows:
        if article.story_id not in latest:
            latest[article.story_id] = article
    return latest


async def _latest_transitions_map(
    session: AsyncSession, story_ids: list[UUID]
) -> dict[UUID, WorkflowTransition]:
    if not story_ids:
        return {}
    rows = (
        await session.execute(
            select(WorkflowTransition)
            .where(WorkflowTransition.story_id.in_(story_ids))
            .distinct(WorkflowTransition.story_id)
            .order_by(
                WorkflowTransition.story_id,
                WorkflowTransition.created_at.desc(),
            )
        )
    ).scalars().all()
    return {row.story_id: row for row in rows if row.story_id}


async def _latest_runs_map(
    session: AsyncSession, story_ids: list[UUID]
) -> dict[UUID, tuple[AgentRun, str | None]]:
    if not story_ids:
        return {}
    rows = (
        await session.execute(
            select(AgentRun, Agent.name)
            .outerjoin(Agent, Agent.id == AgentRun.agent_id)
            .where(AgentRun.story_id.in_(story_ids))
            .distinct(AgentRun.story_id)
            .order_by(AgentRun.story_id, AgentRun.created_at.desc())
        )
    ).all()
    return {run.story_id: (run, agent_name) for run, agent_name in rows if run.story_id}


def _workflow_item(
    story: Story,
    article: Article | None,
    last_transition: WorkflowTransition | None,
    last_run: tuple[AgentRun, str | None] | None,
) -> dict:
    stuck, age = _stuck_for(story.status, story.updated_at)
    metadata = story.metadata_json or {}
    return {
        "story_id": str(story.id),
        "headline": story.headline,
        "description": story.description,
        "category": story.category,
        "status": story.status,
        "priority": story.priority,
        "article_id": str(article.id) if article is not None else None,
        "article_title": article.title if article is not None else None,
        "article_status": article.status if article is not None else None,
        "discovered_at": _iso(story.discovered_at),
        "updated_at": _iso(story.updated_at),
        "age_hours": age,
        "stuck": stuck,
        "sensitive_topics": metadata.get("sensitive_topics")
        or ([metadata["sensitive_topic"]] if metadata.get("sensitive_topic") else []),
        "reason": metadata.get("hold_reason")
        or metadata.get("last_error")
        or metadata.get("revision_feedback"),
        "last_transition": (
            {
                "from_state": last_transition.from_state,
                "to_state": last_transition.to_state,
                "actor_type": last_transition.actor_type,
                "actor_id": last_transition.actor_id,
                "reason": last_transition.reason,
                "created_at": _iso(last_transition.created_at),
            }
            if last_transition is not None
            else None
        ),
        "last_agent_run": (
            {
                "id": str(last_run[0].id),
                "agent_name": last_run[1],
                "task_type": last_run[0].task_type,
                "status": last_run[0].status,
                "error_message": last_run[0].error_message,
                "started_at": _iso(last_run[0].started_at),
                "finished_at": _iso(last_run[0].finished_at),
            }
            if last_run is not None
            else None
        ),
    }


async def get_workflows_board(
    session: AsyncSession,
    *,
    status: str | None = None,
    q: str | None = None,
    limit_per_column: int = 25,
) -> dict:
    await ensure_default_agents(session)

    conditions = []
    status_filter = (status or "all").strip().lower()
    if status_filter and status_filter != "all":
        conditions.append(Story.status == status_filter)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        conditions.append(
            (Story.headline.ilike(pattern))
            | (Story.description.ilike(pattern))
            | (Story.category.ilike(pattern))
            | (
                Article.id.is_not(None)
                & (
                    (Article.title.ilike(pattern))
                    | (Article.summary.ilike(pattern))
                )
            )
        )

    count_stmt = (
        select(Story.status, func.count(Story.id))
        .select_from(Story)
        .outerjoin(Article, Article.story_id == Story.id)
        .group_by(Story.status)
    )
    base = (
        select(Story)
        .outerjoin(Article, Article.story_id == Story.id)
        .order_by(Story.updated_at.desc())
    )
    for condition in conditions:
        count_stmt = count_stmt.where(condition)
        base = base.where(condition)

    count_rows = await session.execute(count_stmt)
    counts = {row[0]: int(row[1] or 0) for row in count_rows.all()}

    rows = (await session.execute(base)).scalars().unique().all()
    by_state: dict[str, list[Story]] = {state: [] for state in STAGE_ORDER}
    for story in rows:
        if story.status in by_state:
            by_state[story.status].append(story)
        else:
            by_state[story.status] = [story]

    selected_stories: list[Story] = []
    for state, state_stories in by_state.items():
        selected_stories.extend(state_stories[:limit_per_column])
    story_ids = [story.id for story in selected_stories]
    article_map = await _latest_article_map(session, story_ids)
    transition_map = await _latest_transitions_map(session, story_ids)
    run_map = await _latest_runs_map(session, story_ids)

    columns: list[dict] = []
    for state in STAGE_ORDER:
        items = [
            _workflow_item(
                story,
                article_map.get(story.id),
                transition_map.get(story.id),
                run_map.get(story.id),
            )
            for story in by_state.get(state, [])[:limit_per_column]
        ]
        columns.append(
            {
                "state": state,
                "count": counts.get(state, 0),
                "items": items,
                "truncated": counts.get(state, 0) > len(items),
            }
        )
    extra_states = [
        state for state in by_state if state not in STAGE_ORDER
    ]
    for state in extra_states:
        items = [
            _workflow_item(
                story,
                article_map.get(story.id),
                transition_map.get(story.id),
                run_map.get(story.id),
            )
            for story in by_state.get(state, [])[:limit_per_column]
        ]
        columns.append(
            {
                "state": state,
                "count": counts.get(state, 0),
                "items": items,
                "truncated": counts.get(state, 0) > len(items),
            }
        )

    return {
        "generated_at": _iso(_utcnow()),
        "total": sum(counts.values()),
        "counts": {state: counts.get(state, 0) for state in STAGE_ORDER},
        "columns": columns,
        "stuck_thresholds_hours": {
            "active": ACTIVE_STUCK_HOURS,
            "review": REVIEW_STUCK_HOURS,
        },
        "stuck_count": sum(
            1
            for story in rows
            if _stuck_for(story.status, story.updated_at)[0]
        ),
    }


async def _story_only_detail(session: AsyncSession, story: Story) -> dict:
    sources_rows = (
        await session.execute(
            select(StorySource, RawNewsItem, Source.name)
            .join(
                RawNewsItem,
                RawNewsItem.id == StorySource.raw_news_item_id,
            )
            .outerjoin(Source, Source.id == RawNewsItem.source_id)
            .where(StorySource.story_id == story.id)
        )
    ).all()
    sources = [
        {
            "id": str(item.id),
            "title": item.title,
            "url": item.url,
            "canonical_url": item.canonical_url,
            "summary": item.summary,
            "source_name": source_name,
            "published_at": _iso(item.published_at),
            "fetched_at": _iso(item.fetched_at),
            "relevance_score": relation.relevance_score,
            "cited_in_article": False,
        }
        for relation, item, source_name in sources_rows
    ]
    research_row = await session.scalar(
        select(ResearchReport)
        .where(ResearchReport.story_id == story.id)
        .order_by(ResearchReport.created_at.desc())
        .limit(1)
    )
    fact_row = await session.scalar(
        select(FactCheckReport)
        .where(FactCheckReport.story_id == story.id)
        .order_by(FactCheckReport.created_at.desc())
        .limit(1)
    )
    claim_rows = (
        await session.execute(
            select(StoryClaim)
            .where(StoryClaim.story_id == story.id)
            .order_by(StoryClaim.created_at.asc())
        )
    ).scalars().all()
    claims = []
    if claim_rows:
        claim_ids = [row.id for row in claim_rows]
        evidence_by_claim: dict[UUID, list[ClaimEvidence]] = {}
        for evidence in (
            await session.execute(
                select(ClaimEvidence)
                .where(ClaimEvidence.claim_id.in_(claim_ids))
                .order_by(ClaimEvidence.accessed_at.desc())
            )
        ).scalars().all():
            evidence_by_claim.setdefault(evidence.claim_id, []).append(evidence)
        claims = [
            {
                "id": str(claim.id),
                "claim_text": claim.claim_text,
                "claim_type": claim.claim_type,
                "status": claim.status,
                "created_at": _iso(claim.created_at),
                "evidence": [
                    {
                        "id": str(ev.id),
                        "source_url": ev.source_url,
                        "source_title": ev.source_title,
                        "supporting_excerpt": ev.supporting_excerpt,
                        "evidence_type": ev.evidence_type,
                        "confidence_score": ev.confidence_score,
                        "accessed_at": _iso(ev.accessed_at),
                    }
                    for ev in evidence_by_claim.get(claim.id, [])
                ],
            }
            for claim in claim_rows
        ]
    run_rows = (
        await session.execute(
            select(AgentRun, Agent.name)
            .outerjoin(Agent, Agent.id == AgentRun.agent_id)
            .where(AgentRun.story_id == story.id)
            .order_by(AgentRun.created_at.desc())
            .limit(30)
        )
    ).all()
    transitions = (
        await session.execute(
            select(WorkflowTransition)
            .where(WorkflowTransition.story_id == story.id)
            .order_by(WorkflowTransition.created_at.asc())
        )
    ).scalars().all()
    return {
        "article": None,
        "story": {
            "id": str(story.id),
            "headline": story.headline,
            "description": story.description,
            "category": story.category,
            "status": story.status,
            "priority": story.priority,
            "metadata": story.metadata_json or {},
            "discovered_at": _iso(story.discovered_at),
            "updated_at": _iso(story.updated_at),
        },
        "current_state": story.status,
        "waiting_since": _iso(story.updated_at),
        "actions": {
            "can_approve": False,
            "can_reject": False,
            "can_request_revision": False,
            "can_hold": False,
            "can_publish": False,
            "can_edit": False,
            "can_retry": story.status in RETRYABLE_STATES,
        },
        "risk_warnings": [],
        "sources": sources,
        "research": (
            {
                "id": str(research_row.id),
                "findings": research_row.findings or {},
                "confidence_score": research_row.confidence_score,
                "created_at": _iso(research_row.created_at),
            }
            if research_row is not None
            else None
        ),
        "fact_check": (
            {
                "id": str(fact_row.id),
                "decision": fact_row.decision,
                "risk_level": fact_row.risk_level,
                "report": fact_row.report or {},
                "created_at": _iso(fact_row.created_at),
            }
            if fact_row is not None
            else None
        ),
        "claims": claims,
        "reviews": [],
        "revisions": [],
        "approvals": [],
        "transitions": [
            {
                "id": str(row.id),
                "story_id": str(row.story_id) if row.story_id else None,
                "article_id": str(row.article_id) if row.article_id else None,
                "from_state": row.from_state,
                "to_state": row.to_state,
                "actor_type": row.actor_type,
                "actor_id": row.actor_id,
                "reason": row.reason,
                "details": row.details or {},
                "created_at": _iso(row.created_at),
            }
            for row in transitions
        ],
        "agent_runs": [
            {
                "id": str(run.id),
                "agent_name": agent_name,
                "task_type": run.task_type,
                "status": run.status,
                "error_message": run.error_message,
                "started_at": _iso(run.started_at),
                "finished_at": _iso(run.finished_at),
                "created_at": _iso(run.created_at),
            }
            for run, agent_name in run_rows
        ],
    }


def _stage_durations(transitions: list[dict]) -> list[dict]:
    durations: list[dict] = []
    parsed: list[tuple[datetime | None, dict]] = []
    for transition in transitions:
        created = transition.get("created_at")
        parsed.append(
            (
                datetime.fromisoformat(created.replace("Z", "+00:00"))
                if created
                else None,
                transition,
            )
        )
    for index, (created, transition) in enumerate(parsed[:-1]):
        next_created = parsed[index + 1][0]
        if created is None or next_created is None:
            continue
        durations.append(
            {
                "state": transition.get("to_state"),
                "entered_at": transition.get("created_at"),
                "left_at": parsed[index + 1][1].get("created_at"),
                "duration_ms": max(
                    0, int((next_created - created).total_seconds() * 1000)
                ),
                "next_state": parsed[index + 1][1].get("to_state"),
            }
        )
    return durations


async def get_workflow_detail(
    session: AsyncSession, story_id: UUID
) -> dict | None:
    story = await session.get(Story, story_id)
    if story is None:
        return None
    await ensure_default_agents(session)
    article = await session.scalar(
        select(Article)
        .where(Article.story_id == story.id)
        .order_by(Article.created_at.desc())
        .limit(1)
    )
    payload = (
        await get_review_payload(session, article.id)
        if article is not None
        else await _story_only_detail(session, story)
    )
    if payload is None:
        return None

    last_run = await session.scalar(
        select(AgentRun)
        .where(AgentRun.story_id == story.id)
        .order_by(AgentRun.created_at.desc())
        .limit(1)
    )
    failed_runs = (
        await session.execute(
            select(AgentRun, Agent.name)
            .outerjoin(Agent, Agent.id == AgentRun.agent_id)
            .where(AgentRun.story_id == story.id)
            .where(AgentRun.status == "failed")
            .order_by(AgentRun.finished_at.desc(), AgentRun.created_at.desc())
            .limit(10)
        )
    ).all()
    transitions = payload.get("transitions") or []
    total_duration_ms = None
    if transitions:
        first = transitions[0].get("created_at")
        if first:
            first_dt = datetime.fromisoformat(first.replace("Z", "+00:00"))
            end_dt = _utcnow()
            if story.status in TERMINAL_STATES and transitions[-1].get("created_at"):
                end_dt = datetime.fromisoformat(
                    transitions[-1]["created_at"].replace("Z", "+00:00")
                )
            total_duration_ms = max(
                0, int((end_dt - first_dt).total_seconds() * 1000)
            )

    stuck, age = _stuck_for(story.status, story.updated_at)
    payload["workflow"] = {
        "story_id": str(story.id),
        "current_state": story.status,
        "article_id": str(article.id) if article is not None else None,
        "age_hours": age,
        "stuck": stuck,
        "stuck_thresholds_hours": {
            "active": ACTIVE_STUCK_HOURS,
            "review": REVIEW_STUCK_HOURS,
        },
        "total_duration_ms": total_duration_ms,
        "stage_durations": _stage_durations(transitions),
        "can_retry": story.status in RETRYABLE_STATES,
        "latest_agent_run": (
            {
                "id": str(last_run.id),
                "task_type": last_run.task_type,
                "status": last_run.status,
                "error_message": last_run.error_message,
                "started_at": _iso(last_run.started_at),
                "finished_at": _iso(last_run.finished_at),
            }
            if last_run is not None
            else None
        ),
        "failed_runs": [
            {
                "id": str(run.id),
                "agent_name": agent_name,
                "task_type": run.task_type,
                "error_message": run.error_message,
                "started_at": _iso(run.started_at),
                "finished_at": _iso(run.finished_at),
            }
            for run, agent_name in failed_runs
        ],
    }
    return payload


async def retry_story(
    session: AsyncSession,
    *,
    story_id: UUID,
    actor: str,
) -> dict:
    story = await session.get(Story, story_id)
    if story is None:
        raise AdminOperationError("Story not found")
    if story.status not in RETRYABLE_STATES:
        raise AdminOperationError(
            f"Story cannot be retried from state {story.status}"
        )
    metadata = dict(story.metadata_json or {})
    stage = metadata.get("resume_stage")
    if not isinstance(stage, str) or stage not in VALID_RESUME_STAGES:
        stage = (metadata.get("revision_stage") if story.status == "needs_revision" else None)
        if not isinstance(stage, str) or stage not in VALID_RESUME_STAGES:
            last_failed = await session.scalar(
                select(AgentRun)
                .where(AgentRun.story_id == story.id)
                .where(AgentRun.status == "failed")
                .order_by(AgentRun.finished_at.desc(), AgentRun.created_at.desc())
                .limit(1)
            )
            stage = (
                TASK_STAGE_MAP.get(last_failed.task_type)
                if last_failed is not None
                else None
            )
        stage = stage or "researching"

    previous_state = story.status
    task_id = str(uuid.uuid4())
    metadata["resume_stage"] = stage
    metadata["resume_reason"] = "Retry requested from Mission Control"
    metadata["retry_requested_by"] = actor
    metadata.pop("last_error", None)
    metadata.pop("hold_reason", None)
    story.metadata_json = metadata
    story.updated_at = _utcnow()

    session.add(
        AuditLog(
            actor_type="admin",
            actor_id=actor,
            action="workflow.retry_requested",
            entity_type="story",
            entity_id=str(story.id),
            details={
                "from_state": previous_state,
                "resume_stage": stage,
                "task_id": task_id,
            },
        )
    )
    session.add(
        SystemEvent(
            event_type="workflow.retry_requested",
            severity="info",
            source="workflow",
            message=(
                f"{actor} requested retry of '{story.headline}' "
                f"from {previous_state} at stage {stage}"
            ),
            details={
                "story_id": str(story.id),
                "from_state": previous_state,
                "resume_stage": stage,
                "task_id": task_id,
            },
            entity_type="story",
            entity_id=str(story.id),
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
                event_type="workflow.retry_enqueue_failed",
                severity="error",
                source="workflow",
                message=f"Failed to enqueue retry for story {story.id}: {exc}",
                details={"story_id": str(story.id), "error": str(exc)[:2000]},
                entity_type="story",
                entity_id=str(story.id),
            )
        )
        await session.commit()
        raise AdminOperationError(
            f"Could not enqueue story retry: {exc}"
        ) from exc
    return {
        "story_id": str(story.id),
        "stage": stage,
        "previous_state": previous_state,
        "task_id": task_id,
        "status": "queued",
    }
