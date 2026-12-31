import logging
import re
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Article, RawNewsItem, Source, Story, StorySource
from app.orchestration.state_machine import ACTIVE_PIPELINE_STATES
from app.services.budget_service import get_budget_status

logger = logging.getLogger(__name__)

CLUSTER_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "have", "has", "are",
    "was", "were", "will", "would", "could", "should", "about", "into", "over",
    "after", "before", "their", "there", "they", "them", "than", "then", "when",
    "where", "which", "while", "what", "who", "how", "why", "not", "but", "its",
    "also", "been", "being", "more", "most", "other", "some", "such", "only",
    "just", "very", "can", "may", "might", "must", "shall", "new", "news",
    "said", "says", "update", "live", "latest", "guide", "big",
}

SENSITIVE_TOPICS = {
    "elections": ("election", "ballot", "vote", "voting", "campaign", "primary"),
    "politics": ("congress", "senate", "parliament", "president", "minister", "policy", "lawmakers"),
    "war_and_conflict": ("war", "military", "missile", "airstrike", "troops", "invasion", "ceasefire", "conflict"),
    "crime_and_accusations": ("crime", "arrest", "charged", "indict", "trial", "convict", "lawsuit", "allegation", "abuse"),
    "medical_and_health": ("health", "medical", "vaccine", "disease", "virus", "hospital", "drug", "fda", "cancer"),
    "financial_claims": ("stock", "market", "invest", "financial", "earnings", "revenue", "crypto", "bitcoin", "bank"),
    "breaking_news": ("breaking", "developing", "unconfirmed", "explosion", "shooting", "emergency"),
}


def _title_tokens(text: str) -> set[str]:
    tokens = {
        token
        for token in re.findall(r"[a-zA-Z0-9][a-zA-Z0-9'-]{2,}", (text or "").lower())
        if token not in CLUSTER_STOPWORDS
    }
    return tokens


def _similarity(left: set[str], right: set[str]) -> float:
    if not left or not right:
        return 0.0
    intersection = len(left & right)
    if intersection < 2:
        return 0.0
    union = len(left | right)
    if not union:
        return 0.0
    return intersection / union


def _detect_sensitive(text: str) -> list[str]:
    tokens = set(re.findall(r"[a-z0-9]+", (text or "").lower()))
    topics = []
    for topic, keywords in SENSITIVE_TOPICS.items():
        if any(keyword in tokens for keyword in keywords):
            topics.append(topic)
    return topics


def _priority_for_score(score: int) -> int:
    if score >= 80:
        return 1
    if score >= 65:
        return 2
    if score >= 50:
        return 3
    if score >= 35:
        return 4
    return 5


def _categories_compatible(left: str | None, right: str | None) -> bool:
    if not left or not right:
        return True
    if left == right:
        return True
    if "general" in {left.lower(), right.lower()}:
        return True
    return False


def _base_score(item: RawNewsItem, reliability: int, cluster_size: int) -> int:
    now = datetime.now(timezone.utc)
    reference_time = item.published_at or item.fetched_at or now
    if reference_time.tzinfo is None:
        reference_time = reference_time.replace(tzinfo=timezone.utc)
    age_hours = max(0.0, (now - reference_time).total_seconds() / 3600)
    recency = max(0.0, 1.0 - age_hours / 48.0) * 30
    reliability_component = max(0, min(100, reliability)) * 0.2
    cluster_component = min(cluster_size, 5) * 8
    return int(max(0, min(100, round(25 + recency + reliability_component + cluster_component))))


async def discover_story_candidates(
    session: AsyncSession,
    *,
    window_hours: int = 48,
    max_items: int = 200,
    max_new_stories: int = 30,
) -> dict:
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=window_hours)

    linked_ids = select(StorySource.raw_news_item_id)
    items = (
        (
            await session.execute(
                select(RawNewsItem)
                .where(~RawNewsItem.id.in_(linked_ids))
                .where(
                    or_(
                        RawNewsItem.published_at >= cutoff,
                        and_(
                            RawNewsItem.published_at.is_(None),
                            RawNewsItem.fetched_at >= cutoff,
                        ),
                    )
                )
                .order_by(
                    func.coalesce(RawNewsItem.published_at, RawNewsItem.fetched_at).desc()
                )
                .limit(max_items)
            )
        )
        .scalars()
        .all()
    )

    if not items:
        return {
            "processed": 0,
            "new_stories": 0,
            "linked_items": 0,
            "new_story_titles": [],
            "reason": "no_unlinked_items_in_window",
        }

    source_ids = {item.source_id for item in items}
    sources = {
        source.id: source
        for source in (
            await session.execute(select(Source).where(Source.id.in_(source_ids)))
        )
        .scalars()
        .all()
    }

    existing_stories = (
        (
            await session.execute(
                select(Story)
                .where(
                    Story.status.notin_(("published", "rejected", "archived"))
                )
                .where(Story.discovered_at >= cutoff - timedelta(days=2))
            )
        )
        .scalars()
        .all()
    )

    touched: dict[UUID, Story] = {}
    clusters: list[dict] = []

    for story in existing_stories:
        tokens = _title_tokens(f"{story.headline} {story.description or ''}")
        initial_count = max(1, int((story.metadata_json or {}).get("cluster_size", 1)))
        clusters.append(
            {
                "story": story,
                "tokens": tokens,
                "category": story.category,
                "is_new": False,
                "item_ids": set(),
                "text_parts": [story.headline, story.description or ""],
                "reliability_total": 50 * initial_count,
                "item_count": initial_count,
                "latest_time": story.discovered_at,
            }
        )
        touched[story.id] = story

    new_stories = 0
    linked_items = 0
    new_story_titles: list[str] = []

    for item in items:
        rel = int(sources.get(item.source_id).reliability_score) if item.source_id in sources else 50
        tokens = _title_tokens(item.title)
        matched_cluster = None
        best_similarity = 0.0

        for cluster in clusters:
            if not _categories_compatible(cluster["category"], item.category):
                continue
            similarity = _similarity(cluster["tokens"], tokens)
            if similarity > best_similarity and similarity >= 0.45:
                best_similarity = similarity
                matched_cluster = cluster

        if matched_cluster is not None:
            story = matched_cluster["story"]
            if item.id not in matched_cluster["item_ids"]:
                session.add(
                    StorySource(
                        story_id=story.id,
                        raw_news_item_id=item.id,
                        relevance_score=max(1, min(100, int(best_similarity * 100))),
                    )
                )
                matched_cluster["item_ids"].add(item.id)
                matched_cluster["item_count"] += 1
                matched_cluster["reliability_total"] += rel
                matched_cluster["text_parts"].append(item.title)
                if item.summary:
                    matched_cluster["text_parts"].append(item.summary[:500])
                item_time = item.published_at or item.fetched_at
                if item_time and item_time > matched_cluster["latest_time"]:
                    matched_cluster["latest_time"] = item_time
                linked_items += 1
                touched[story.id] = story
            continue

        if new_stories >= max_new_stories:
            continue

        metadata = {
            "score": 0,
            "base_score": 0,
            "cluster_size": 1,
            "source_count": 1,
            "sensitive_topics": _detect_sensitive(f"{item.title} {item.summary or ''}"),
            "ingestion_origin": "rss",
        }
        story = Story(
            headline=item.title[:500],
            description=(item.summary or "")[:1000] or None,
            category=item.category or "general",
            status="discovered",
            priority=3,
            metadata_json=metadata,
        )
        session.add(story)
        await session.flush()

        session.add(
            StorySource(
                story_id=story.id,
                raw_news_item_id=item.id,
                relevance_score=100,
            )
        )
        new_stories += 1
        if len(new_story_titles) < 20:
            new_story_titles.append(story.headline[:200])

        cluster = {
            "story": story,
            "tokens": tokens,
            "category": story.category,
            "is_new": True,
            "item_ids": {item.id},
            "text_parts": [item.title, item.summary or ""],
            "reliability_total": rel,
            "item_count": 1,
            "latest_time": item.published_at or item.fetched_at or now,
        }
        clusters.append(cluster)
        touched[story.id] = story

    for cluster in clusters:
        story = cluster["story"]
        if story.id not in touched:
            continue
        item_count = max(1, int(cluster["item_count"]))
        reliability_avg = cluster["reliability_total"] / item_count
        latest_time = cluster.get("latest_time") or story.discovered_at
        if latest_time is not None and latest_time.tzinfo is None:
            latest_time = latest_time.replace(tzinfo=timezone.utc)
        age_hours = max(
            0.0,
            (now - latest_time).total_seconds() / 3600 if latest_time else 48.0,
        )
        recency_component = max(0.0, 1.0 - age_hours / 48.0) * 30
        base_score = int(
            max(
                0,
                min(
                    100,
                    round(25 + recency_component + 0.2 * min(100, reliability_avg)),
                ),
            )
        )
        score = min(100, base_score + min(item_count - 1, 4) * 8)
        metadata = dict(story.metadata_json or {})
        metadata["score"] = score
        metadata["base_score"] = base_score
        metadata["cluster_size"] = item_count
        metadata["source_count"] = max(
            1,
            int(metadata.get("source_count", 1)),
            len(cluster["item_ids"]) or 1,
        )
        metadata["sensitive_topics"] = sorted(
            set(metadata.get("sensitive_topics", []))
            | set(_detect_sensitive(" ".join(cluster["text_parts"])))
        )
        story.metadata_json = metadata
        story.priority = _priority_for_score(score)
        if cluster["is_new"] and not story.description and cluster["text_parts"]:
            description = (
                cluster["text_parts"][1] if len(cluster["text_parts"]) > 1 else ""
            )
            story.description = description[:1000] or None

    await session.flush()
    return {
        "processed": len(items),
        "new_stories": new_stories,
        "linked_items": linked_items,
        "new_story_titles": new_story_titles,
        "reason": None,
    }


async def select_stories_for_pipeline(
    session: AsyncSession,
    *,
    limit: int | None = None,
) -> dict:
    now = datetime.now(timezone.utc)
    budget = await get_budget_status(session)

    if not budget["api_key_configured"]:
        return {
            "selected": [],
            "reason": "api_key_not_configured",
            "configured_providers": budget.get("configured_providers", []),
        }
    if budget["budget_exceeded"]:
        return {"selected": [], "reason": "budget_exceeded", "budget": budget}

    running_agents = int(budget["running_agent_runs"])
    max_concurrent = int(budget["max_concurrent_agent_runs"])
    max_articles_per_day = int(budget["max_articles_per_day"])
    if running_agents >= max_concurrent:
        return {
            "selected": [],
            "reason": "concurrency_limit_reached",
            "running_agent_runs": running_agents,
            "max_concurrent_agent_runs": max_concurrent,
        }

    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    published_today = await session.scalar(
        select(func.count(Article.id)).where(
            Article.status == "published",
            Article.published_at.is_not(None),
            Article.published_at >= day_start,
        )
    )
    slots = max(0, max_articles_per_day - int(published_today or 0))
    if slots <= 0:
        return {
            "selected": [],
            "reason": "max_articles_per_day_reached",
            "published_today": int(published_today or 0),
            "max_articles_per_day": max_articles_per_day,
        }

    active_pipelines = await session.scalar(
        select(func.count(Story.id)).where(Story.status.in_(ACTIVE_PIPELINE_STATES))
    )
    active_pipeline_count = int(active_pipelines or 0)
    concurrency_slots = max(0, max_concurrent - active_pipeline_count)
    if concurrency_slots <= 0:
        return {
            "selected": [],
            "reason": "active_pipeline_limit_reached",
            "active_pipelines": active_pipeline_count,
            "max_concurrent_agent_runs": max_concurrent,
        }

    requested_limit = limit if limit is not None else max_concurrent
    capacity = max(0, min(int(requested_limit), concurrency_slots, slots))
    if capacity <= 0:
        return {
            "selected": [],
            "reason": "no_capacity",
            "requested_limit": int(requested_limit),
            "concurrency_slots": concurrency_slots,
            "slots_remaining": slots,
            "active_pipelines": active_pipeline_count,
        }

    stories = (
        (
            await session.execute(
                select(Story)
                .where(Story.status == "discovered")
                .where(Story.metadata_json["queued_at"].astext.is_(None))
                .order_by(Story.priority.asc(), Story.discovered_at.desc())
                .limit(capacity)
            )
        )
        .scalars()
        .all()
    )

    selected = []
    selected_stories: list[dict] = []
    for story in stories:
        metadata = dict(story.metadata_json or {})
        metadata["queued_at"] = now.isoformat()
        story.metadata_json = metadata
        selected.append(story.id)
        selected_stories.append(
            {
                "id": str(story.id),
                "headline": story.headline,
                "category": story.category,
                "priority": story.priority,
                "score": metadata.get("score"),
            }
        )

    await session.commit()
    return {
        "selected": [str(story_id) for story_id in selected],
        "selected_stories": selected_stories,
        "reason": None,
        "published_today": int(published_today or 0),
        "max_articles_per_day": max_articles_per_day,
        "slots_remaining_before_run": slots,
    }


async def create_manual_story(
    session: AsyncSession,
    *,
    headline: str,
    description: str | None = None,
    category: str | None = None,
    source_ids: list[UUID] | None = None,
) -> Story:
    source_ids = source_ids or []
    raw_items: list[RawNewsItem] = []
    if source_ids:
        raw_items = list(
            (
                await session.execute(
                    select(RawNewsItem).where(RawNewsItem.id.in_(source_ids))
                )
            )
            .scalars()
            .all()
        )

    metadata = {
        "score": 90,
        "base_score": 90,
        "cluster_size": max(1, len(raw_items)),
        "source_count": len(raw_items),
        "sensitive_topics": _detect_sensitive(f"{headline} {description or ''}"),
        "ingestion_origin": "manual",
        "manual": True,
    }
    story = Story(
        headline=headline[:500],
        description=description[:2000] if description else None,
        category=category or "general",
        status="discovered",
        priority=_priority_for_score(90),
        metadata_json=metadata,
    )
    session.add(story)
    await session.flush()

    for item in raw_items:
        session.add(
            StorySource(
                story_id=story.id,
                raw_news_item_id=item.id,
                relevance_score=100,
            )
        )
    await session.flush()
    return story


async def load_story_and_sources(
    session: AsyncSession, story_id: UUID
) -> tuple[Story | None, list[RawNewsItem]]:
    story = await session.get(Story, story_id)
    if story is None:
        return None, []

    result = await session.execute(
        select(RawNewsItem)
        .join(StorySource, StorySource.raw_news_item_id == RawNewsItem.id)
        .where(StorySource.story_id == story_id)
        .order_by(StorySource.relevance_score.desc().nullslast())
    )
    return story, list(result.scalars().all())
