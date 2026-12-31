import asyncio
import logging
import re
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import httpx

from app.core.config import settings
from app.tools.image_search import (
    ImageCandidate,
    ImageSearchError,
    search_images,
    search_wikimedia_images,
)
from app.tools.validation.url_validator import (
    URLValidationError,
    validate_public_url,
)

logger = logging.getLogger(__name__)

ALLOWED_CONTENT_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

MAX_IMAGE_BYTES = 10 * 1024 * 1024
DOWNLOAD_TIMEOUT_SECONDS = 20.0

_WORD_RE = re.compile(r"[A-Za-z0-9'-]{2,}")


def _clean_query(text: str | None) -> str:
    tokens = _WORD_RE.findall((text or "").lower())
    return " ".join(tokens[:10]).strip()


def _image_query(article) -> list[str]:
    queries: list[str] = []
    if article.title:
        queries.append(_clean_query(article.title))
    if article.category:
        queries.append(_clean_query(article.category))
    meta = article.seo_metadata if isinstance(article.seo_metadata, dict) else {}
    tags = [str(tag) for tag in (meta.get("tags") or []) if tag][:3]
    if tags:
        queries.append(_clean_query(" ".join(tags)))
    fallback = _clean_query(article.title) or "technology"
    queries.append(fallback)
    return list(dict.fromkeys(q for q in queries if q))


def _ext_for_content_type(content_type: str | None) -> str | None:
    if not content_type:
        return None
    return ALLOWED_CONTENT_TYPES.get(content_type.split(";")[0].strip().lower())


def _rank(candidate: ImageCandidate) -> tuple[int, int, int]:
    width = candidate.width or 0
    height = candidate.height or 0
    landscape = 0 if width >= height else 1
    large = 0 if width >= 1200 else 1
    return (large, landscape, -(width or 0))


async def download_image(url: str, slug: str) -> dict | None:
    try:
        cleaned = await validate_public_url(url)
    except URLValidationError as exc:
        logger.info("Rejected image URL %s: %s", url, exc)
        return None

    timeout = httpx.Timeout(DOWNLOAD_TIMEOUT_SECONDS, connect=8.0)
    async with httpx.AsyncClient(
        timeout=timeout,
        follow_redirects=False,
        headers={"User-Agent": "GreyBoxMedia/0.1 (cover image download)"},
    ) as client:
        try:
            response = await client.get(cleaned)
        except Exception as exc:
            logger.info("Image download failed for %s: %s", url, exc)
            return None

    if response.status_code >= 400:
        logger.info("Image download returned HTTP %s for %s", response.status_code, url)
        return None

    content_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
    ext = _ext_for_content_type(content_type)
    body = response.content
    if not ext or not body:
        logger.info("Unsupported or empty image from %s (%s)", url, content_type)
        return None
    if len(body) > MAX_IMAGE_BYTES:
        logger.info("Image too large from %s (%s bytes)", url, len(body))
        return None

    safe_slug = re.sub(r"[^a-z0-9-]+", "-", (slug or "article").lower()).strip("-")[:80] or "article"
    filename = f"{safe_slug}-{uuid4().hex[:8]}{ext}"
    articles_dir = Path(settings.media_root) / "articles"
    articles_dir.mkdir(parents=True, exist_ok=True)
    destination = articles_dir / filename
    destination.write_bytes(body)

    return {
        "url": f"/media/articles/{filename}",
        "filename": filename,
        "content_type": content_type,
        "bytes": len(body),
    }


async def ensure_cover_image(session, article) -> dict | None:
    if getattr(article, "featured_image_url", None):
        return None

    candidates: list[ImageCandidate] = []
    seen: set[str] = set()
    for query in _image_query(article):
        for search_fn in (search_wikimedia_images, search_images):
            try:
                results = await search_fn(query, page_size=8)
            except ImageSearchError as exc:
                logger.warning("Image search failed for '%s': %s", query, exc)
                continue
            for candidate in results:
                if candidate.url not in seen:
                    seen.add(candidate.url)
                    candidates.append(candidate)
            # Stop early once the primary (keyless) source returned candidates.
            if results and search_fn is search_wikimedia_images:
                break
        await asyncio.sleep(0.5)

    candidates.sort(key=_rank)

    for candidate in candidates:
        downloaded = await download_image(candidate.url, slug=article.slug)
        if downloaded is None:
            continue
        article.featured_image_url = downloaded["url"]
        meta = dict(article.seo_metadata or {})
        meta["image_metadata"] = {
            "provider": "Openverse",
            "title": candidate.title,
            "creator": candidate.creator,
            "creator_url": candidate.creator_url,
            "license": candidate.license,
            "license_version": candidate.license_version,
            "license_url": candidate.license_url,
            "source": candidate.source or candidate.foreign_landing_url,
            "source_url": candidate.foreign_landing_url,
            "width": candidate.width,
            "height": candidate.height,
            "downloaded_at": datetime.now(timezone.utc).isoformat(),
            "file": downloaded["filename"],
        }
        article.seo_metadata = meta
        return {
            "article_id": str(article.id),
            "featured_image_url": downloaded["url"],
            "filename": downloaded["filename"],
            "creator": candidate.creator,
            "license": candidate.license,
            "source_url": candidate.foreign_landing_url,
        }

    logger.info("No reusable image found for article %s", getattr(article, "id", None))
    return None
