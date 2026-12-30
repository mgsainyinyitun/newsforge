import logging
from datetime import datetime, timezone
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ApprovalError
from app.models import (
    Article,
    AuditLog,
    HumanApproval,
    Story,
    SystemEvent,
    WorkflowTransition,
)
from app.orchestration.transitions import transition_story
from app.services.image_service import ensure_cover_image
from app.services.settings_service import get_effective_settings

logger = logging.getLogger(__name__)


async def _load_article(session: AsyncSession, article_id: UUID) -> tuple[Article, Story | None]:
    article = await session.get(Article, article_id)
    if article is None:
        raise ApprovalError("Article not found")
    story = await session.get(Story, article.story_id) if article.story_id else None
    return article, story


def _record_audit(
    session: AsyncSession,
    *,
    action: str,
    article: Article,
    reviewer_id: str | None,
    comments: str | None,
) -> None:
    session.add(
        AuditLog(
            actor_type="human",
            actor_id=reviewer_id,
            action=action,
            entity_type="article",
            entity_id=str(article.id),
            details={"comments": comments},
        )
    )


async def record_human_decision(
    session: AsyncSession,
    *,
    article_id: UUID,
    decision: str,
    reviewer_id: str | None = None,
    comments: str | None = None,
) -> dict:
    if decision not in {"approved", "rejected", "needs_revision"}:
        raise ApprovalError("Unsupported approval decision")

    article, story = await _load_article(session, article_id)
    current_state = story.status if story is not None else article.status

    if decision == "approved":
        if current_state != "pending_approval":
            raise ApprovalError(
                f"Article can only be approved from pending_approval (current: {current_state})"
            )
        target_state = "approved"
    elif decision == "rejected":
        if current_state not in {"pending_approval", "needs_revision", "on_hold", "approved"}:
            raise ApprovalError(
                f"Article cannot be rejected from state {current_state}"
            )
        target_state = "rejected"
    else:
        if current_state not in {"pending_approval", "approved", "on_hold"}:
            raise ApprovalError(
                f"Revision can only be requested from pending_approval, approved or on_hold "
                f"(current: {current_state})"
            )
        target_state = "needs_revision"

    approval = HumanApproval(
        article_id=article.id,
        story_id=article.story_id,
        decision=decision,
        reviewer_id=reviewer_id,
        comments=comments,
    )
    session.add(approval)
    await session.flush()

    if decision == "needs_revision":
        metadata = dict(story.metadata_json or {}) if story is not None else {}
        metadata["revision_stage"] = "writing"
        metadata["revision_feedback"] = comments or "Human reviewer requested revisions"
        if story is not None:
            story.metadata_json = metadata

    if story is not None:
        await transition_story(
            session,
            story,
            target_state,
            actor_type="human",
            actor_id=reviewer_id,
            reason=f"Human decision: {decision}"
            + (f" - {comments}" if comments else ""),
            article=article,
            metadata={"human_approval_id": str(approval.id)},
        )
    else:
        from_state = article.status
        article.status = target_state
        session.add(
            WorkflowTransition(
                article_id=article.id,
                from_state=from_state,
                to_state=target_state,
                actor_type="human",
                actor_id=reviewer_id,
                reason=f"Human decision: {decision}",
                details={"human_approval_id": str(approval.id)},
            )
        )

    _record_audit(
        session,
        action=f"article.{decision}",
        article=article,
        reviewer_id=reviewer_id,
        comments=comments,
    )
    await session.flush()

    auto_published = False
    if decision == "approved":
        runtime = await get_effective_settings(session)
        if runtime.get("auto_publish_after_approval"):
            await publish_article(session, article_id=article.id)
            auto_published = True
            session.add(
                SystemEvent(
                    event_type="article.auto_published",
                    severity="info",
                    source="publishing",
                    message=(
                        f"{reviewer_id or 'reviewer'} approved article "
                        f"'{article.title}'; auto-published immediately"
                    ),
                    details={
                        "article_id": str(article.id),
                        "approval_id": str(approval.id),
                        "approved_by": reviewer_id,
                    },
                    entity_type="article",
                    entity_id=str(article.id),
                )
            )
            await session.flush()

    return {
        "approval_id": str(approval.id),
        "article_id": str(article.id),
        "story_id": str(article.story_id) if article.story_id else None,
        "decision": decision,
        "article_status": article.status,
        "story_status": story.status if story is not None else None,
        "auto_published": auto_published,
        "published_at": article.published_at.isoformat() if article.published_at else None,
        "created_at": approval.created_at.isoformat() if approval.created_at else None,
    }


async def publish_article(session: AsyncSession, *, article_id: UUID) -> dict:
    article, story = await _load_article(session, article_id)
    current_state = story.status if story is not None else article.status

    if current_state != "approved" or article.status != "approved":
        raise ApprovalError(
            f"Article must be approved before publishing (current: {current_state})"
        )

    if not article.featured_image_url:
        try:
            await ensure_cover_image(session, article)
        except Exception as exc:
            logger.warning(
                "Cover image enrichment failed before publishing article %s: %s",
                article.id,
                exc,
            )

    if article.published_at is None:
        article.published_at = datetime.now(timezone.utc)

    if story is not None:
        await transition_story(
            session,
            story,
            "published",
            actor_type="publisher",
            actor_id="publishing-service",
            reason="Separate publishing action after human approval",
            article=article,
        )
    else:
        from_state = article.status
        article.status = "published"
        session.add(
            WorkflowTransition(
                article_id=article.id,
                from_state=from_state,
                to_state="published",
                actor_type="publisher",
                actor_id="publishing-service",
                reason="Separate publishing action after human approval",
            )
        )

    session.add(
        AuditLog(
            actor_type="publisher",
            actor_id="publishing-service",
            action="article.published",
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
        "published_at": article.published_at.isoformat() if article.published_at else None,
    }


async def list_approvals_for_article(
    session: AsyncSession, article_id: UUID
) -> list[HumanApproval]:
    result = await session.execute(
        select(HumanApproval)
        .where(HumanApproval.article_id == article_id)
        .order_by(HumanApproval.created_at.desc())
    )
    return list(result.scalars().all())
