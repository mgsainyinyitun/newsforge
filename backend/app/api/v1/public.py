import html
import math
import time
from datetime import datetime, timezone
from email.utils import format_datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import Text, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models import Article
from app.services.video import video_service
from app.schemas.public import (
    PublicArticleDetail,
    PublicArticleList,
    PublicArticleSummary,
    PublicCategory,
    PublicCategoryArticles,
    PublicCategoryList,
)

PUBLISHED = "published"
CACHE_CONTROL = "public, max-age=60, stale-while-revalidate=120"
FEED_CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=600"
PUBLIC_RATE_LIMIT_PER_MINUTE = 120


async def public_rate_limit(request: Request) -> None:
    redis = getattr(request.app.state, "redis", None)
    if redis is None:
        return
    forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = (
        forwarded.split(",")[0].strip()
        or (request.client.host if request.client else "unknown")
    )
    window = int(time.time() // 60)
    key = f"nf:ratelimit:public:{client_ip}:{window}"
    try:
        count = int(await redis.incr(key))
        if count == 1:
            await redis.expire(key, 70)
        if count > PUBLIC_RATE_LIMIT_PER_MINUTE:
            raise HTTPException(
                status_code=429,
                detail="Too many requests",
                headers={"Retry-After": "60"},
            )
    except HTTPException:
        raise
    except Exception:
        return


router = APIRouter(
    prefix="/public",
    tags=["Public"],
    dependencies=[Depends(public_rate_limit)],
)

CATEGORY_META: dict[str, dict] = {
    "artificial-intelligence": {
        "name": "Artificial Intelligence",
        "short_name": "AI",
        "description": "Reporting on artificial intelligence, machine learning and the companies shaping them.",
        "aliases": ["ai"],
    },
    "technology": {
        "name": "Technology",
        "short_name": "Tech",
        "description": "Devices, platforms, software and the technology industry.",
        "aliases": ["tech"],
    },
    "business": {
        "name": "Business",
        "short_name": "Business",
        "description": "Companies, markets, deals and the economy.",
        "aliases": [],
    },
    "science": {
        "name": "Science",
        "short_name": "Science",
        "description": "Research, discovery and the science behind the headlines.",
        "aliases": [],
    },
    "world": {
        "name": "World",
        "short_name": "World",
        "description": "International affairs, geopolitics and global events.",
        "aliases": ["world-news"],
    },
    "politics": {
        "name": "Politics",
        "short_name": "Politics",
        "description": "Policy, government, elections and public affairs.",
        "aliases": [],
    },
    "health": {
        "name": "Health",
        "short_name": "Health",
        "description": "Medicine, public health and wellbeing.",
        "aliases": [],
    },
    "sports": {
        "name": "Sports",
        "short_name": "Sports",
        "description": "Competitions, teams, athletes and the business of sport.",
        "aliases": [],
    },
    "entertainment": {
        "name": "Entertainment",
        "short_name": "Culture",
        "description": "Film, music, games, media and culture.",
        "aliases": ["culture"],
    },
    "general": {
        "name": "General",
        "short_name": "News",
        "description": "General news and other stories.",
        "aliases": [],
    },
}

ALIASES: dict[str, str] = {}
for _slug, _meta in CATEGORY_META.items():
    ALIASES[_slug] = _slug
    for _alias in _meta["aliases"]:
        ALIASES[_alias] = _slug
ALIASES["ai"] = "artificial-intelligence"
ALIASES["artificial intelligence"] = "artificial-intelligence"


def canonical_category(value: str | None) -> str:
    raw = (value or "general").strip().lower().replace("_", " ").replace("-", " ")
    raw = " ".join(raw.split())
    if raw in ALIASES:
        return ALIASES[raw]
    dashed = raw.replace(" ", "-")
    return ALIASES.get(dashed, dashed or "general")


def category_variants(slug: str) -> list[str]:
    canonical = canonical_category(slug)
    meta = CATEGORY_META.get(canonical, {})
    values = {canonical, slug.strip().lower()}
    values.update(meta.get("aliases", []))
    values.add(canonical.replace("-", " "))
    return sorted(v for v in values if v)


def category_payload(slug: str, count: int) -> dict:
    canonical = canonical_category(slug)
    meta = CATEGORY_META.get(
        canonical,
        {
            "name": canonical.replace("-", " ").title(),
            "short_name": canonical.replace("-", " ").title(),
            "description": f"News and analysis about {canonical.replace('-', ' ')}.",
            "aliases": [],
        },
    )
    return {
        "slug": canonical,
        "name": meta["name"],
        "short_name": meta["short_name"],
        "description": meta["description"],
        "count": count,
        "aliases": list(meta.get("aliases", [])),
    }


def reading_time_minutes(content: dict | None) -> int:
    words = 0
    sections = (content or {}).get("sections") if isinstance(content, dict) else None
    if isinstance(sections, list):
        for section in sections:
            if not isinstance(section, dict):
                continue
            words += len(str(section.get("heading") or "").split())
            for paragraph in section.get("paragraphs") or []:
                words += len(str(paragraph or "").split())
    return max(1, math.ceil(words / 200)) if words else 1


def article_summary(article: Article) -> dict:
    seo_metadata = article.seo_metadata if isinstance(article.seo_metadata, dict) else {}
    tags = seo_metadata.get("tags") if isinstance(seo_metadata.get("tags"), list) else []
    return {
        "id": article.id,
        "title": article.title,
        "slug": article.slug,
        "summary": article.summary,
        "category": canonical_category(article.category),
        "category_label": category_payload(canonical_category(article.category), 0)["name"],
        "seo_title": article.seo_title,
        "seo_description": article.seo_description,
        "featured_image_url": article.featured_image_url,
        "published_at": article.published_at,
        "updated_at": article.updated_at,
        "reading_time_minutes": reading_time_minutes(article.content),
        "tags": [str(tag) for tag in tags if tag],
        "author": "Grey Box Editorial Team",
    }


def article_detail(article: Article) -> dict:
    data = article_summary(article)
    data["content"] = article.content if isinstance(article.content, dict) else {}
    data["source_urls"] = [
        str(url) for url in (article.source_urls or []) if isinstance(url, str) and url
    ]
    seo_metadata = article.seo_metadata if isinstance(article.seo_metadata, dict) else {}
    data["image_metadata"] = (
        seo_metadata.get("image_metadata")
        if isinstance(seo_metadata.get("image_metadata"), dict)
        else None
    )
    return data


def _published_condition():
    return (Article.status == PUBLISHED, Article.published_at.is_not(None))


async def _count_published(
    session: AsyncSession,
    extra_conditions: list | None = None,
) -> int:
    stmt = select(func.count()).select_from(Article).where(*_published_condition())
    if extra_conditions:
        stmt = stmt.where(*extra_conditions)
    return int(await session.scalar(stmt) or 0)


async def _published_page(
    session: AsyncSession,
    *,
    page: int,
    limit: int,
    extra_conditions: list | None = None,
) -> tuple[list[Article], int]:
    conditions = list(_published_condition())
    if extra_conditions:
        conditions.extend(extra_conditions)
    total = int(
        await session.scalar(select(func.count()).select_from(Article).where(*conditions)) or 0
    )
    result = await session.execute(
        select(Article)
        .where(*conditions)
        .order_by(Article.published_at.desc(), Article.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    )
    return list(result.scalars().all()), total


def _page_payload(items: list[Article], page: int, limit: int, total: int) -> dict:
    return {
        "items": [article_summary(item) for item in items],
        "page": page,
        "limit": limit,
        "total": total,
        "total_pages": math.ceil(total / limit) if total else 0,
    }


def _set_cache(response: Response, value: str = CACHE_CONTROL) -> None:
    response.headers["Cache-Control"] = value


@router.get("/articles", response_model=PublicArticleList)
async def list_articles(
    response: Response,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=24),
    category: str | None = Query(default=None, max_length=60),
):
    conditions = []
    if category:
        conditions.append(
            func.lower(Article.category).in_(category_variants(category))
        )

    async with AsyncSessionLocal() as session:
        items, total = await _published_page(
            session,
            page=page,
            limit=limit,
            extra_conditions=conditions,
        )

    _set_cache(response)
    return _page_payload(items, page, limit, total)


@router.get("/articles/{slug}", response_model=PublicArticleDetail)
async def get_article(slug: str, response: Response):
    async with AsyncSessionLocal() as session:
        article = await session.scalar(
            select(Article).where(
                Article.slug == slug,
                Article.status == PUBLISHED,
                Article.published_at.is_not(None),
            )
        )
    if article is None:
        raise HTTPException(status_code=404, detail="Article not found")

    _set_cache(response)
    return article_detail(article)


@router.get("/featured", response_model=PublicArticleList)
async def featured_articles(
    response: Response,
    limit: int = Query(default=5, ge=1, le=12),
):
    async with AsyncSessionLocal() as session:
        items, total = await _published_page(session, page=1, limit=limit)
    _set_cache(response)
    return _page_payload(items, 1, limit, total)


@router.get("/trending", response_model=PublicArticleList)
async def trending_articles(
    response: Response,
    limit: int = Query(default=6, ge=1, le=12),
):
    async with AsyncSessionLocal() as session:
        items, total = await _published_page(session, page=1, limit=limit)
    _set_cache(response)
    return _page_payload(items, 1, limit, total)


@router.get("/categories", response_model=PublicCategoryList)
async def list_categories(response: Response):
    async with AsyncSessionLocal() as session:
        rows = (
            await session.execute(
                select(Article.category, func.count(Article.id))
                .where(*_published_condition())
                .group_by(Article.category)
            )
        ).all()

    counts: dict[str, int] = {}
    for raw_category, count in rows:
        canonical = canonical_category(raw_category)
        counts[canonical] = counts.get(canonical, 0) + int(count)

    ordered = [
        category_payload(slug, counts[slug])
        for slug in CATEGORY_META
        if counts.get(slug, 0) > 0
    ]
    for slug, count in counts.items():
        if slug not in CATEGORY_META and count > 0:
            ordered.append(category_payload(slug, count))

    _set_cache(response)
    return {"items": ordered}


@router.get("/categories/{slug}", response_model=PublicCategoryArticles)
async def category_articles(
    slug: str,
    response: Response,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=24),
):
    canonical = canonical_category(slug)
    variants = category_variants(slug)
    async with AsyncSessionLocal() as session:
        items, total = await _published_page(
            session,
            page=page,
            limit=limit,
            extra_conditions=[func.lower(Article.category).in_(variants)],
        )

    if total == 0 and canonical not in CATEGORY_META:
        raise HTTPException(status_code=404, detail="Category not found")

    category = category_payload(canonical, total)
    _set_cache(response)
    payload = _page_payload(items, page, limit, total)
    payload["category"] = category
    return payload


@router.get("/search", response_model=PublicArticleList)
async def search_articles(
    response: Response,
    q: str = Query(min_length=1, max_length=100),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=12, ge=1, le=24),
):
    term = q.strip()
    if not term:
        _set_cache(response)
        return {"items": [], "page": page, "limit": limit, "total": 0, "total_pages": 0}

    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    pattern = f"%{escaped}%"
    conditions = [
        or_(
            Article.title.ilike(pattern, escape="\\"),
            Article.summary.ilike(pattern, escape="\\"),
            Article.seo_title.ilike(pattern, escape="\\"),
            Article.seo_description.ilike(pattern, escape="\\"),
            cast(Article.content, Text).ilike(pattern, escape="\\"),
            cast(Article.seo_metadata, Text).ilike(pattern, escape="\\"),
        )
    ]

    async with AsyncSessionLocal() as session:
        items, total = await _published_page(
            session,
            page=page,
            limit=limit,
            extra_conditions=conditions,
        )

    _set_cache(response)
    return _page_payload(items, page, limit, total)


@router.get("/related/{article_id}", response_model=list[PublicArticleSummary])
async def related_articles(
    article_id: UUID,
    response: Response,
    limit: int = Query(default=3, ge=1, le=12),
):
    async with AsyncSessionLocal() as session:
        source = await session.scalar(
            select(Article).where(
                Article.id == article_id,
                Article.status == PUBLISHED,
                Article.published_at.is_not(None),
            )
        )
        if source is None:
            raise HTTPException(status_code=404, detail="Article not found")

        variants = category_variants(source.category or "general")
        items = list(
            (
                await session.execute(
                    select(Article)
                    .where(
                        *_published_condition(),
                        Article.id != source.id,
                        func.lower(Article.category).in_(variants),
                    )
                    .order_by(Article.published_at.desc(), Article.created_at.desc())
                    .limit(limit)
                )
            )
            .scalars()
            .all()
        )
        if not items:
            items = list(
                (
                    await session.execute(
                        select(Article)
                        .where(*_published_condition(), Article.id != source.id)
                        .order_by(Article.published_at.desc(), Article.created_at.desc())
                        .limit(limit)
                    )
                )
                .scalars()
                .all()
            )

    _set_cache(response)
    return [article_summary(item) for item in items]


def _rss_xml(articles: list[Article]) -> str:
    site_url = settings.public_site_url.rstrip("/")
    now = datetime.now(timezone.utc)
    last_build = articles[0].published_at if articles and articles[0].published_at else now
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
        "<channel>",
        "<title>Grey Box Media</title>",
        f"<link>{html.escape(site_url)}</link>",
        "<description>Independent technology, science and world news — researched and explained.</description>",
        "<language>en-us</language>",
        f"<lastBuildDate>{format_datetime(last_build)}</lastBuildDate>",
        f'<atom:link href="{html.escape(site_url)}/rss.xml" rel="self" type="application/rss+xml" />',
    ]
    for article in articles:
        link = f"{site_url}/article/{article.slug}"
        title = html.escape(article.title)
        description = html.escape(article.summary or article.seo_description or "")
        parts.extend(
            [
                "<item>",
                f"<title>{title}</title>",
                f"<link>{html.escape(link)}</link>",
                f'<guid isPermaLink="true">{html.escape(link)}</guid>',
                f"<description>{description}</description>",
            ]
        )
        if article.category:
            parts.append(f"<category>{html.escape(canonical_category(article.category))}</category>")
        if article.published_at:
            parts.append(f"<pubDate>{format_datetime(article.published_at)}</pubDate>")
        parts.append("</item>")
    parts.extend(["</channel>", "</rss>"])
    return "".join(parts)


@router.get("/rss.xml")
async def rss_feed(response: Response):
    async with AsyncSessionLocal() as session:
        items, _ = await _published_page(session, page=1, limit=30)
    _set_cache(response, FEED_CACHE_CONTROL)
    return Response(
        content=_rss_xml(items),
        media_type="application/rss+xml; charset=utf-8",
        headers={"Cache-Control": FEED_CACHE_CONTROL},
    )


def _public_video_payload(detail: dict) -> dict:
    current = detail.get("current_render") or detail.get("latest_render") or {}
    article = detail.get("article") or {}
    script = detail.get("script") or {}
    storyboard = detail.get("storyboard") or {}
    scenes = storyboard.get("scenes") or []
    transcript_parts: list[str] = []
    if script:
        if script.get("hook"):
            transcript_parts.append(str(script["hook"]))
        for segment in script.get("segments") or []:
            narration = segment.get("narration") if isinstance(segment, dict) else None
            if narration:
                transcript_parts.append(str(narration))
        if script.get("closing_text"):
            transcript_parts.append(str(script["closing_text"]))
    if not transcript_parts:
        transcript_parts = [
            str(scene.get("narration"))
            for scene in scenes
            if isinstance(scene, dict) and scene.get("narration")
        ]
    assets = detail.get("assets") or []
    subtitle = next(
        (
            asset
            for asset in assets
            if asset.get("asset_type") == "subtitle"
            and str(asset.get("storage_key") or "").endswith(".vtt")
        ),
        None,
    )
    return {
        "id": detail.get("id"),
        "title": detail.get("title"),
        "slug": detail.get("slug"),
        "format": detail.get("format"),
        "width": detail.get("width"),
        "height": detail.get("height"),
        "fps": detail.get("fps"),
        "published_at": detail.get("published_at"),
        "video_url": current.get("url"),
        "duration_seconds": current.get("duration_seconds"),
        "checksum": current.get("checksum"),
        "poster_url": article.get("featured_image_url"),
        "article": (
            {
                "id": article.get("id"),
                "title": article.get("title"),
                "slug": article.get("slug"),
            }
            if article
            else None
        ),
        "transcript": "\n\n".join(transcript_parts),
        "subtitle_url": subtitle.get("url") if subtitle else None,
        "scenes": len(scenes),
        "sources": script.get("source_urls") or [],
    }


@router.get("/videos")
async def public_videos(
    response: Response,
    format: str | None = Query(default=None, max_length=20),
    limit: int = Query(default=24, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
):
    async with AsyncSessionLocal() as session:
        details = await video_service.list_published_videos(
            session, format_filter=format, limit=limit, offset=offset
        )
    payload = [_public_video_payload(item) for item in details]
    _set_cache(response)
    return {"items": payload, "total": len(payload)}


@router.get("/videos/{slug}")
async def public_video_detail(slug: str, response: Response):
    async with AsyncSessionLocal() as session:
        detail = await video_service.get_video_by_slug(session, slug)
    if detail is None:
        raise HTTPException(status_code=404, detail="Video not found")
    _set_cache(response)
    return _public_video_payload(detail)
