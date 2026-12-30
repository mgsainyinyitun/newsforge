from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Article, Story, WorkflowTransition
from app.orchestration.state_machine import (
    ARTICLE_STATUSES,
    normalize_state,
    validate_transition,
)


async def transition_story(
    session: AsyncSession,
    story: Story,
    to_state: str,
    *,
    actor_type: str = "workflow",
    actor_id: str | None = None,
    reason: str | None = None,
    article: Article | None = None,
    metadata: dict[str, Any] | None = None,
) -> WorkflowTransition:
    from_state, normalized_to = validate_transition(
        story.status,
        to_state,
        actor_type,
    )

    story.status = normalized_to
    if article is not None and normalized_to in ARTICLE_STATUSES:
        article.status = normalized_to

    transition = WorkflowTransition(
        story_id=story.id,
        article_id=article.id if article is not None else None,
        from_state=from_state,
        to_state=normalized_to,
        actor_type=actor_type,
        actor_id=actor_id,
        reason=reason,
        details=metadata,
    )
    session.add(transition)
    await session.flush()
    return transition


async def get_transition_history(
    session: AsyncSession, story_id: UUID
) -> list[WorkflowTransition]:
    from sqlalchemy import select

    result = await session.execute(
        select(WorkflowTransition)
        .where(WorkflowTransition.story_id == story_id)
        .order_by(WorkflowTransition.created_at.asc())
    )
    return list(result.scalars().all())
