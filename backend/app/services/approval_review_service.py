from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ApprovalError
from app.models import (
    Agent,
    AgentRun,
    Article,
    ArticleRevision,
    ArticleSource,
    AuditLog,
    ClaimEvidence,
    EditorialReview,
    FactCheckReport,
    HumanApproval,
    RawNewsItem,
    ResearchReport,
    Source,
    Story,
    StoryClaim,
    StorySource,
    SystemEvent,
    WorkflowTransition,
)
from app.orchestration.transitions import transition_story
from app.services.approval_service import (
    publish_article,
    record_human_decision,
)
from app.services.settings_service import get_effective_settings

EDITABLE_STATES = {
    "draft",
    "discovered",
    "researching",
    "fact_checking",
    "ready_for_writing",
    "writing",
    "qa_review",
    "pending_approval",
    "approved",
    "needs_revision",
    "on_hold",
    "failed",
}
PUBLISHABLE_STATES = {"approved"}
REJECTABLE_STATES = {"pending_approval", "needs_revision", "on_hold", "approved"}
REVISION_STATES = {"pending_approval", "approved", "on_hold"}


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _serialize_transition(row: WorkflowTransition) -> dict:
    return {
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


def _serialize_review(row: EditorialReview) -> dict:
    return {
        "id": str(row.id),
        "review_type": row.review_type,
        "decision": row.decision,
        "score": row.score,
        "report": row.report or {},
        "requires_human_review": row.requires_human_review,
        "created_at": _iso(row.created_at),
    }


def _serialize_fact_check(row: FactCheckReport | None) -> dict | None:
    if row is None:
        return None
    return {
        "id": str(row.id),
        "decision": row.decision,
        "risk_level": row.risk_level,
        "report": row.report or {},
        "created_at": _iso(row.created_at),
    }


def _serialize_research(row: ResearchReport | None) -> dict | None:
    if row is None:
        return None
    return {
        "id": str(row.id),
        "findings": row.findings or {},
        "confidence_score": row.confidence_score,
        "created_at": _iso(row.created_at),
    }


def _risk_warnings(
    *,
    story: Story | None,
    fact_check: FactCheckReport | None,
    reviews: list[EditorialReview],
) -> list[str]:
    warnings: list[str] = []
    if fact_check is not None:
        if fact_check.risk_level in {"high", "critical"}:
            warnings.append(f"Fact-check risk level: {fact_check.risk_level}")
        report = fact_check.report or {}
        for claim in report.get("unsupported_claims") or []:
            if isinstance(claim, str):
                warnings.append(f"Unsupported claim: {claim}")
        for contradiction in report.get("contradictions") or []:
            if isinstance(contradiction, dict):
                description = contradiction.get("description")
                if description:
                    warnings.append(f"Contradiction: {description}")
    if reviews:
        latest_qa = next(
            (r for r in reviews if r.review_type in {"editorial_qa", "editor_in_chief"}),
            None,
        )
        if latest_qa is not None:
            report = latest_qa.report or {}
            for issue in report.get("issues") or []:
                if isinstance(issue, str):
                    warnings.append(f"QA issue: {issue}")
            checks = report.get("checks") or {}
            if isinstance(checks, dict):
                for name, status in checks.items():
                    if status == "failed":
                        warnings.append(f"QA check failed: {name}")
                    elif status == "needs_human_check":
                        warnings.append(f"QA check requires human review: {name}")
    if story is not None:
        metadata = story.metadata_json or {}
        topics = metadata.get("sensitive_topics")
        if isinstance(topics, list):
            for topic in topics:
                if isinstance(topic, str):
                    warnings.append(f"Sensitive topic: {topic}")
        elif metadata.get("sensitive_topic"):
            warnings.append(f"Sensitive topic: {metadata['sensitive_topic']}")
    deduped: list[str] = []
    for item in warnings:
        if item not in deduped:
            deduped.append(item)
    return deduped


async def get_review_payload(session: AsyncSession, article_id: UUID) -> dict | None:
    article = await session.get(Article, article_id)
    if article is None:
        return None
    story = await session.get(Story, article.story_id) if article.story_id else None

    article_source_rows = (
        await session.execute(
            select(ArticleSource).where(ArticleSource.article_id == article.id)
        )
    ).scalars().all()
    story_source_rows: list[StorySource] = []
    if story is not None:
        story_source_rows = (
            await session.execute(
                select(StorySource).where(StorySource.story_id == story.id)
            )
        ).scalars().all()

    citation_notes = {
        row.raw_news_item_id: row.citation_note for row in article_source_rows
    }
    relevance = {
        row.raw_news_item_id: row.relevance_score for row in story_source_rows
    }
    raw_ids = set(citation_notes) | set(relevance)
    sources: list[dict] = []
    if raw_ids:
        source_rows = (
            await session.execute(
                select(RawNewsItem, Source.name)
                .outerjoin(Source, Source.id == RawNewsItem.source_id)
                .where(RawNewsItem.id.in_(raw_ids))
            )
        ).all()
        for item, source_name in source_rows:
            sources.append(
                {
                    "id": str(item.id),
                    "title": item.title,
                    "url": item.url,
                    "canonical_url": item.canonical_url,
                    "summary": item.summary,
                    "source_name": source_name,
                    "publisher": item.author,
                    "published_at": _iso(item.published_at),
                    "fetched_at": _iso(item.fetched_at),
                    "citation_note": citation_notes.get(item.id),
                    "relevance_score": relevance.get(item.id),
                    "cited_in_article": item.id in citation_notes,
                }
            )
        sources.sort(key=lambda s: (not s["cited_in_article"], s["title"] or ""))

    research_row = None
    fact_check_row = None
    claims: list[dict] = []
    transitions: list[WorkflowTransition] = []
    agent_runs: list[dict] = []
    if story is not None:
        research_row = await session.scalar(
            select(ResearchReport)
            .where(ResearchReport.story_id == story.id)
            .order_by(ResearchReport.created_at.desc())
            .limit(1)
        )
        fact_check_row = await session.scalar(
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
        claim_ids = [row.id for row in claim_rows]
        evidence_by_claim: dict[UUID, list[ClaimEvidence]] = {}
        if claim_ids:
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
        agent_runs = [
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
        ]

    review_conditions = [EditorialReview.article_id == article.id]
    if article.story_id:
        review_conditions.append(EditorialReview.story_id == article.story_id)
    review_rows = (
        await session.execute(
            select(EditorialReview)
            .where(or_(*review_conditions))
            .order_by(EditorialReview.created_at.desc())
        )
    ).scalars().all()
    approvals = (
        await session.execute(
            select(HumanApproval)
            .where(HumanApproval.article_id == article.id)
            .order_by(HumanApproval.created_at.desc())
        )
    ).scalars().all()
    revisions = (
        await session.execute(
            select(ArticleRevision)
            .where(ArticleRevision.article_id == article.id)
            .order_by(ArticleRevision.revision_number.asc())
        )
    ).scalars().all()

    transition_conditions = [WorkflowTransition.article_id == article.id]
    if story is not None:
        transition_conditions.append(WorkflowTransition.story_id == story.id)
    transitions = (
        await session.execute(
            select(WorkflowTransition)
            .where(or_(*transition_conditions))
            .order_by(WorkflowTransition.created_at.asc())
        )
    ).scalars().all()

    current_state = story.status if story is not None else article.status
    pending_transition = next(
        (t for t in reversed(transitions) if t.to_state == "pending_approval"), None
    )
    warnings = _risk_warnings(story=story, fact_check=fact_check_row, reviews=review_rows)
    runtime = await get_effective_settings(session)

    return {
        "auto_publish_after_approval": bool(
            runtime.get("auto_publish_after_approval")
        ),
        "article": {
            "id": str(article.id),
            "story_id": str(article.story_id) if article.story_id else None,
            "title": article.title,
            "slug": article.slug,
            "summary": article.summary,
            "content": article.content or {},
            "category": article.category,
            "status": article.status,
            "seo_title": article.seo_title,
            "seo_description": article.seo_description,
            "seo_metadata": article.seo_metadata or {},
            "source_urls": article.source_urls or [],
            "featured_image_url": article.featured_image_url,
            "published_at": _iso(article.published_at),
            "created_at": _iso(article.created_at),
            "updated_at": _iso(article.updated_at),
        },
        "story": (
            {
                "id": str(story.id),
                "headline": story.headline,
                "description": story.description,
                "category": story.category,
                "status": story.status,
                "priority": story.priority,
                "metadata": story.metadata_json or {},
                "discovered_at": _iso(story.discovered_at),
                "updated_at": _iso(story.updated_at),
            }
            if story is not None
            else None
        ),
        "current_state": current_state,
        "waiting_since": _iso(
            pending_transition.created_at
            if pending_transition is not None
            else article.updated_at
        ),
        "actions": {
            "can_approve": current_state == "pending_approval",
            "can_reject": current_state in REJECTABLE_STATES,
            "can_request_revision": current_state in REVISION_STATES,
            "can_hold": current_state not in {
                "published",
                "archived",
                "rejected",
                "on_hold",
            },
            "can_publish": current_state in PUBLISHABLE_STATES
            and article.status == "approved",
            "can_edit": current_state in EDITABLE_STATES,
            "can_retry": current_state in {"failed", "on_hold", "needs_revision"},
        },
        "risk_warnings": warnings,
        "sources": sources,
        "research": _serialize_research(research_row),
        "fact_check": _serialize_fact_check(fact_check_row),
        "claims": claims,
        "reviews": [_serialize_review(row) for row in review_rows],
        "revisions": [
            {
                "id": str(row.id),
                "revision_number": row.revision_number,
                "title": row.title,
                "content": row.content or {},
                "change_reason": row.change_reason,
                "created_at": _iso(row.created_at),
            }
            for row in revisions
        ],
        "approvals": [
            {
                "id": str(row.id),
                "decision": row.decision,
                "reviewer_id": row.reviewer_id,
                "comments": row.comments,
                "created_at": _iso(row.created_at),
            }
            for row in approvals
        ],
        "transitions": [_serialize_transition(row) for row in transitions],
        "agent_runs": agent_runs,
    }


async def list_approval_items(
    session: AsyncSession,
    *,
    status: str | None = "pending_approval",
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict:
    conditions = []
    status_filter = (status or "pending_approval").strip().lower()
    if status_filter not in {"all", ""}:
        conditions.append(
            or_(
                Article.status == status_filter,
                Story.status == status_filter,
            )
        )
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        conditions.append(
            or_(
                Article.title.ilike(pattern),
                Article.summary.ilike(pattern),
                Article.category.ilike(pattern),
                Story.headline.ilike(pattern),
            )
        )

    base = select(Article, Story).outerjoin(Story, Story.id == Article.story_id)
    count_stmt = (
        select(func.count(Article.id))
        .select_from(Article)
        .outerjoin(Story, Story.id == Article.story_id)
    )
    for condition in conditions:
        base = base.where(condition)
        count_stmt = count_stmt.where(condition)

    total = int(await session.scalar(count_stmt) or 0)
    rows = (
        await session.execute(
            base.order_by(Article.updated_at.desc()).limit(limit).offset(offset)
        )
    ).all()

    article_ids = [article.id for article, _ in rows]
    story_ids = [story.id for _, story in rows if story is not None]
    reviews_by_article: dict[UUID, EditorialReview] = {}
    if article_ids:
        review_rows = (
            await session.execute(
                select(EditorialReview)
                .where(EditorialReview.article_id.in_(article_ids))
                .order_by(EditorialReview.created_at.desc())
            )
        ).scalars().all()
        for review in review_rows:
            reviews_by_article.setdefault(review.article_id, review)
    fact_checks_by_story: dict[UUID, FactCheckReport] = {}
    if story_ids:
        fc_rows = (
            await session.execute(
                select(FactCheckReport)
                .where(FactCheckReport.story_id.in_(story_ids))
                .order_by(FactCheckReport.created_at.desc())
            )
        ).scalars().all()
        for fc in fc_rows:
            fact_checks_by_story.setdefault(fc.story_id, fc)

    items: list[dict] = []
    for article, story in rows:
        review = reviews_by_article.get(article.id)
        fc = fact_checks_by_story.get(story.id) if story is not None else None
        metadata = (story.metadata_json or {}) if story is not None else {}
        items.append(
            {
                "article_id": str(article.id),
                "story_id": str(article.story_id) if article.story_id else None,
                "title": article.title,
                "slug": article.slug,
                "summary": article.summary,
                "category": article.category,
                "current_state": story.status if story is not None else article.status,
                "article_status": article.status,
                "story_status": story.status if story is not None else None,
                "priority": story.priority if story is not None else None,
                "headline": story.headline if story is not None else None,
                "sensitive_topics": metadata.get("sensitive_topics")
                or ([metadata["sensitive_topic"]] if metadata.get("sensitive_topic") else []),
                "fact_check_decision": fc.decision if fc is not None else None,
                "fact_check_risk": fc.risk_level if fc is not None else None,
                "qa_decision": review.decision if review is not None else None,
                "qa_score": review.score if review is not None else None,
                "published_at": _iso(article.published_at),
                "created_at": _iso(article.created_at),
                "updated_at": _iso(article.updated_at),
            }
        )
    runtime = await get_effective_settings(session)
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": items,
        "auto_publish_after_approval": bool(
            runtime.get("auto_publish_after_approval")
        ),
    }


async def update_article_content(
    session: AsyncSession,
    *,
    article_id: UUID,
    payload: dict,
    actor: str,
) -> dict:
    article = await session.get(Article, article_id)
    if article is None:
        raise ApprovalError("Article not found")
    story = await session.get(Story, article.story_id) if article.story_id else None
    current_state = story.status if story is not None else article.status
    if current_state not in EDITABLE_STATES:
        raise ApprovalError(f"Article cannot be edited in state {current_state}")

    def clean_text(value, *, field: str, max_len: int | None = None, required: bool = False):
        if value is None:
            if required:
                raise ApprovalError(f"{field} is required")
            return None
        if not isinstance(value, str):
            raise ApprovalError(f"{field} must be a string")
        cleaned = value.strip()
        if required and not cleaned:
            raise ApprovalError(f"{field} cannot be empty")
        if max_len is not None and len(cleaned) > max_len:
            raise ApprovalError(f"{field} must be at most {max_len} characters")
        return cleaned

    updates: dict = {}
    if "title" in payload and payload["title"] is not None:
        title = clean_text(payload["title"], field="title", max_len=300, required=True)
        if title != article.title:
            updates["title"] = title
    if "summary" in payload and payload["summary"] is not None:
        summary = clean_text(payload["summary"], field="summary", max_len=5000)
        if summary != article.summary:
            updates["summary"] = summary
    if "content" in payload and payload["content"] is not None:
        content = payload["content"]
        if not isinstance(content, dict):
            raise ApprovalError("content must be an object with a sections list")
        sections = content.get("sections")
        if sections is not None and not isinstance(sections, list):
            raise ApprovalError("content.sections must be a list")
        if content != (article.content or {}):
            updates["content"] = content
    if "category" in payload and payload["category"] is not None:
        category = clean_text(payload["category"], field="category", max_len=100)
        if category != article.category:
            updates["category"] = category
    if "seo_title" in payload and payload["seo_title"] is not None:
        seo_title = clean_text(payload["seo_title"], field="seo_title", max_len=300)
        if seo_title != article.seo_title:
            updates["seo_title"] = seo_title
    if "seo_description" in payload and payload["seo_description"] is not None:
        seo_description = clean_text(
            payload["seo_description"], field="seo_description", max_len=500
        )
        if seo_description != article.seo_description:
            updates["seo_description"] = seo_description
    if "featured_image_url" in payload and payload["featured_image_url"] is not None:
        featured = clean_text(
            payload["featured_image_url"], field="featured_image_url", max_len=2000
        )
        if featured and not (
            featured.startswith("http://")
            or featured.startswith("https://")
            or featured.startswith("/media/")
        ):
            raise ApprovalError(
                "featured_image_url must start with http://, https:// or /media/"
            )
        if featured != article.featured_image_url:
            updates["featured_image_url"] = featured
    if "source_urls" in payload and payload["source_urls"] is not None:
        source_urls = payload["source_urls"]
        if not isinstance(source_urls, list) or len(source_urls) > 50:
            raise ApprovalError("source_urls must be a list of at most 50 URLs")
        cleaned_urls: list[str] = []
        for url in source_urls:
            if not isinstance(url, str) or not url.strip():
                raise ApprovalError("source_urls entries must be non-empty strings")
            value = url.strip()
            if len(value) > 2000:
                raise ApprovalError("source URL is too long")
            cleaned_urls.append(value)
        if cleaned_urls != (article.source_urls or []):
            updates["source_urls"] = cleaned_urls

    if not updates:
        raise ApprovalError("No changed fields supplied")

    change_reason = clean_text(
        payload.get("change_reason"), field="change_reason", max_len=2000
    ) or "Edited in Mission Control"

    next_revision = int(
        await session.scalar(
            select(func.coalesce(func.max(ArticleRevision.revision_number), 0)).where(
                ArticleRevision.article_id == article.id
            )
        )
        or 0
    ) + 1

    previous = {
        "title": article.title,
        "summary": article.summary,
        "category": article.category,
        "seo_title": article.seo_title,
        "seo_description": article.seo_description,
        "content": article.content,
        "source_urls": article.source_urls,
    }
    for field, value in updates.items():
        setattr(article, field, value)
    article.updated_at = _utcnow()
    await session.flush()

    session.add(
        ArticleRevision(
            article_id=article.id,
            revision_number=next_revision,
            title=article.title,
            content={
                "sections": (article.content or {}).get("sections", []),
                "summary": article.summary,
                "seo_title": article.seo_title,
                "seo_description": article.seo_description,
                "source_urls": article.source_urls,
                "manual_edit": True,
                "edited_by": actor,
            },
            change_reason=change_reason,
        )
    )
    session.add(
        AuditLog(
            actor_type="admin",
            actor_id=actor,
            action="article.edited",
            entity_type="article",
            entity_id=str(article.id),
            details={
                "changed_fields": sorted(updates.keys()),
                "revision_number": next_revision,
                "change_reason": change_reason,
                "previous": {
                    key: previous[key] for key in updates if key in previous
                },
            },
        )
    )
    session.add(
        SystemEvent(
            event_type="article.edited",
            severity="info",
            source="admin",
            message=f"{actor} edited article '{article.title}'",
            details={
                "article_id": str(article.id),
                "changed_fields": sorted(updates.keys()),
                "revision_number": next_revision,
            },
            entity_type="article",
            entity_id=str(article.id),
        )
    )
    await session.flush()
    return {"article_id": str(article.id), "revision_number": next_revision}


async def place_article_on_hold(
    session: AsyncSession,
    *,
    article_id: UUID,
    actor: str,
    comments: str | None,
) -> dict:
    article = await session.get(Article, article_id)
    if article is None:
        raise ApprovalError("Article not found")
    story = await session.get(Story, article.story_id) if article.story_id else None
    current_state = story.status if story is not None else article.status
    if current_state in {"published", "archived", "rejected"}:
        raise ApprovalError(f"Article cannot be placed on hold from state {current_state}")
    if current_state == "on_hold":
        raise ApprovalError("Article is already on hold")

    reason = (comments or "").strip() or "Placed on hold by administrator"
    if story is not None:
        metadata = dict(story.metadata_json or {})
        metadata["hold_reason"] = reason
        metadata["held_by"] = actor
        story.metadata_json = metadata
        await transition_story(
            session,
            story,
            "on_hold",
            actor_type="admin",
            actor_id=actor,
            reason=reason,
            article=article,
        )
    else:
        from_state = article.status
        article.status = "on_hold"
        session.add(
            WorkflowTransition(
                article_id=article.id,
                from_state=from_state,
                to_state="on_hold",
                actor_type="admin",
                actor_id=actor,
                reason=reason,
            )
        )
    session.add(
        AuditLog(
            actor_type="admin",
            actor_id=actor,
            action="article.held",
            entity_type="article",
            entity_id=str(article.id),
            details={"reason": reason},
        )
    )
    session.add(
        SystemEvent(
            event_type="article.held",
            severity="warning",
            source="approval",
            message=f"{actor} placed '{article.title}' on hold",
            details={"article_id": str(article.id), "reason": reason},
            entity_type="article",
            entity_id=str(article.id),
        )
    )
    await session.flush()
    return {
        "article_id": str(article.id),
        "story_id": str(article.story_id) if article.story_id else None,
        "article_status": article.status,
        "story_status": story.status if story is not None else None,
    }


async def list_research_items(session: AsyncSession, *, limit: int = 20) -> list[dict]:
    research_rows = (
        await session.execute(
            select(ResearchReport)
            .order_by(ResearchReport.created_at.desc())
            .limit(max(limit * 3, 30))
        )
    ).scalars().all()
    fact_rows = (
        await session.execute(
            select(FactCheckReport)
            .order_by(FactCheckReport.created_at.desc())
            .limit(max(limit * 3, 30))
        )
    ).scalars().all()
    latest_research: dict[UUID, ResearchReport] = {}
    latest_fact: dict[UUID, FactCheckReport] = {}
    timestamps: dict[UUID, datetime] = {}
    for row in research_rows:
        if row.story_id not in latest_research:
            latest_research[row.story_id] = row
            timestamps[row.story_id] = max(
                timestamps.get(row.story_id, row.created_at), row.created_at
            )
    for row in fact_rows:
        if row.story_id not in latest_fact:
            latest_fact[row.story_id] = row
            timestamps[row.story_id] = max(
                timestamps.get(row.story_id, row.created_at), row.created_at
            )
    story_ids = sorted(timestamps, key=lambda sid: timestamps[sid], reverse=True)[:limit]
    if not story_ids:
        return []
    stories = {
        story.id: story
        for story in (
            await session.execute(select(Story).where(Story.id.in_(story_ids)))
        ).scalars().all()
    }
    articles: dict[UUID, Article] = {}
    for article in (
        await session.execute(
            select(Article)
            .where(Article.story_id.in_(story_ids))
            .order_by(Article.created_at.desc())
        )
    ).scalars().all():
        articles.setdefault(article.story_id, article)

    source_counts = dict(
        (
            await session.execute(
                select(StorySource.story_id, func.count(StorySource.raw_news_item_id))
                .where(StorySource.story_id.in_(story_ids))
                .group_by(StorySource.story_id)
            )
        ).all()
    )
    evidence_counts = dict(
        (
            await session.execute(
                select(StoryClaim.story_id, func.count(ClaimEvidence.id))
                .join(ClaimEvidence, ClaimEvidence.claim_id == StoryClaim.id)
                .where(StoryClaim.story_id.in_(story_ids))
                .group_by(StoryClaim.story_id)
            )
        ).all()
    )
    claim_counts = dict(
        (
            await session.execute(
                select(StoryClaim.story_id, func.count(StoryClaim.id))
                .where(StoryClaim.story_id.in_(story_ids))
                .group_by(StoryClaim.story_id)
            )
        ).all()
    )

    items: list[dict] = []
    for story_id in story_ids:
        story = stories.get(story_id)
        if story is None:
            continue
        research = latest_research.get(story_id)
        fact = latest_fact.get(story_id)
        article = articles.get(story_id)
        items.append(
            {
                "story_id": str(story.id),
                "headline": story.headline,
                "description": story.description,
                "category": story.category,
                "status": story.status,
                "priority": story.priority,
                "discovered_at": _iso(story.discovered_at),
                "updated_at": _iso(story.updated_at),
                "article_id": str(article.id) if article is not None else None,
                "article_title": article.title if article is not None else None,
                "article_status": article.status if article is not None else None,
                "research": _serialize_research(research),
                "fact_check": _serialize_fact_check(fact),
                "sources_count": int(source_counts.get(story_id, 0) or 0),
                "claims_count": int(claim_counts.get(story_id, 0) or 0),
                "evidence_count": int(evidence_counts.get(story_id, 0) or 0),
            }
        )
    return items


async def decide_approval(
    session: AsyncSession,
    *,
    article_id: UUID,
    decision: str,
    actor: str,
    comments: str | None,
) -> dict:
    result = await record_human_decision(
        session,
        article_id=article_id,
        decision=decision,
        reviewer_id=actor,
        comments=comments,
    )
    session.add(
        SystemEvent(
            event_type=f"approval.{decision}",
            severity="warning" if decision in {"rejected", "needs_revision"} else "info",
            source="approval",
            message=f"{actor} {decision} article {result['article_id']}",
            details={
                "article_id": result["article_id"],
                "decision": decision,
                "comments": comments,
            },
            entity_type="article",
            entity_id=result["article_id"],
        )
    )
    await session.flush()
    return result


async def publish_after_approval(
    session: AsyncSession,
    *,
    article_id: UUID,
    actor: str,
) -> dict:
    result = await publish_article(session, article_id=article_id)
    session.add(
        SystemEvent(
            event_type="article.published",
            severity="info",
            source="publishing",
            message=f"{actor} published article '{result['article_id']}'",
            details={"article_id": result["article_id"], "actor": actor},
            entity_type="article",
            entity_id=result["article_id"],
        )
    )
    await session.flush()
    return result
