import calendar

from datetime import datetime, timezone

import feedparser
import httpx

from app.ingestion.normalizer import (
    calculate_content_hash,
    clean_html,
    normalize_url,
)


USER_AGENT = (
    "GreyBoxMedia/0.1 "
    "(RSS metadata collector; contact: admin@example.com)"
)


def parse_feed_date(value) -> datetime | None:
    if not value:
        return None

    try:
        timestamp = calendar.timegm(value)

        return datetime.fromtimestamp(
            timestamp,
            tz=timezone.utc,
        )

    except (TypeError, ValueError, OverflowError):
        return None


async def fetch_feed(feed_url: str) -> list[dict]:
    """
    Download and parse one RSS or Atom feed.
    """

    timeout = httpx.Timeout(20.0)

    async with httpx.AsyncClient(
        timeout=timeout,
        follow_redirects=False,
        headers={"User-Agent": USER_AGENT},
    ) as client:

        response = await client.get(feed_url)
        response.raise_for_status()

    parsed = feedparser.parse(response.content)

    if parsed.bozo and not parsed.entries:
        raise ValueError(
            f"Invalid or unreadable feed: {parsed.bozo_exception}"
        )

    results = []

    for entry in parsed.entries:
        title = clean_html(entry.get("title"))

        link = entry.get("link")

        if not title or not link:
            continue

        try:
            canonical_url = normalize_url(link)
        except ValueError:
            continue

        summary_raw = (
            entry.get("summary")
            or entry.get("description")
        )

        summary = clean_html(summary_raw)

        published_at = parse_feed_date(
            entry.get("published_parsed")
            or entry.get("updated_parsed")
        )

        author = entry.get("author")

        results.append({
            "external_id": entry.get("id"),
            "title": title[:1000],
            "url": link[:2000],
            "canonical_url": canonical_url[:2000],
            "summary": summary,
            "author": author[:300] if author else None,
            "published_at": published_at,
            "content_hash": calculate_content_hash(
                title,
                summary,
            ),
        })

    return results
