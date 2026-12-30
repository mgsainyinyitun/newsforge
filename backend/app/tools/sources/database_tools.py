import re
from uuid import UUID

from sqlalchemy import or_, select

from app.db.session import AsyncSessionLocal
from app.models import RawNewsItem, Source, Story, StorySource


def _query_tokens(query: str, limit: int = 8) -> list[str]:
    tokens = re.findall(r"[a-zA-Z0-9][a-zA-Z0-9'-]{2,}", (query or "").lower())
    seen: list[str] = []
    for token in tokens:
        if token not in seen:
            seen.append(token)
        if len(seen) >= limit:
            break
    return seen


async def search_database(query: str, limit: int = 8) -> list[dict]:
    limit = max(1, min(int(limit), 25))
    tokens = _query_tokens(query)

    async with AsyncSessionLocal() as session:
        statement = (
            select(RawNewsItem, Source.name)
            .join(Source, Source.id == RawNewsItem.source_id)
        )

        if tokens:
            conditions = []
            for token in tokens:
                pattern = f"%{token}%"
                conditions.extend(
                    [
                        RawNewsItem.title.ilike(pattern),
                        RawNewsItem.summary.ilike(pattern),
                    ]
                )
            statement = statement.where(or_(*conditions))

        statement = statement.order_by(
            RawNewsItem.published_at.desc().nullslast(),
            RawNewsItem.fetched_at.desc(),
        ).limit(limit)

        rows = (await session.execute(statement)).all()

    results = []
    for item, source_name in rows:
        results.append(
            {
                "id": str(item.id),
                "title": item.title,
                "url": item.url,
                "summary": (item.summary or "")[:600],
                "category": item.category,
                "source_name": source_name,
                "published_at": item.published_at.isoformat() if item.published_at else None,
            }
        )
    return results


async def get_story_sources(story_id: str | UUID) -> dict:
    try:
        story_uuid = story_id if isinstance(story_id, UUID) else UUID(str(story_id))
    except (TypeError, ValueError):
        return {"error": "Invalid story id", "sources": []}

    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_uuid)
        if story is None:
            return {"error": "Story not found", "sources": []}

        statement = (
            select(RawNewsItem, Source.name, StorySource.relevance_score)
            .join(StorySource, StorySource.raw_news_item_id == RawNewsItem.id)
            .join(Source, Source.id == RawNewsItem.source_id)
            .where(StorySource.story_id == story_uuid)
            .order_by(StorySource.relevance_score.desc().nullslast())
        )
        rows = (await session.execute(statement)).all()

    return {
        "story": {
            "id": str(story.id),
            "headline": story.headline,
            "description": story.description,
            "category": story.category,
            "status": story.status,
            "metadata": story.metadata_json or {},
        },
        "sources": [
            {
                "id": str(item.id),
                "title": item.title,
                "url": item.url,
                "summary": (item.summary or "")[:800],
                "category": item.category,
                "source_name": source_name,
                "published_at": item.published_at.isoformat() if item.published_at else None,
                "relevance_score": relevance_score,
            }
            for item, source_name, relevance_score in rows
        ],
    }
