import asyncio
import logging

import httpx
from pydantic import BaseModel

logger = logging.getLogger(__name__)

OPENVERSE_ENDPOINT = "https://api.openverse.org/v1/images/"

# Licenses that generally permit commercial use and modification.
SAFE_LICENSES = {"by", "by-sa", "cc0", "pdm"}

USER_AGENT = "GreyBoxMedia/0.1 (editorial cover-image research)"

WIKIMEDIA_API = "https://commons.wikimedia.org/w/api.php"

_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "have", "has", "are",
    "was", "were", "will", "would", "could", "should", "about", "after",
    "before", "their", "there", "they", "them", "than", "then", "when",
    "where", "which", "what", "who", "how", "why", "not", "but", "its",
    "also", "been", "being", "more", "most", "other", "some", "such", "only",
    "just", "very", "new", "news", "said", "says", "into", "over", "via",
    "your", "our", "their", "during", "among", "into",
}


def _map_wikimedia_license(license_name: str | None) -> str | None:
    if not license_name:
        return None
    value = license_name.strip().lower()
    if "cc0" in value or value == "public domain dedication":
        return "cc0"
    if value.startswith("cc by-sa"):
        return "by-sa"
    if value.startswith("cc by"):
        return "by"
    if "public domain" in value or value in {"pdm", "publicdomain", "pd-mark"}:
        return "pdm"
    return None



class ImageSearchError(Exception):
    pass


class ImageCandidate(BaseModel):
    id: str
    title: str = ""
    url: str
    thumbnail: str | None = None
    width: int | None = None
    height: int | None = None
    license: str | None = None
    license_url: str | None = None
    license_version: str | None = None
    creator: str | None = None
    creator_url: str | None = None
    source: str | None = None
    foreign_landing_url: str | None = None


async def search_images(query: str, page_size: int = 8) -> list[ImageCandidate]:
    """Search Openverse for reusable images matching a query."""
    cleaned = (query or "").strip()
    if not cleaned:
        return []

    bounded = max(1, min(int(page_size), 20))
    params = {
        "q": cleaned,
        "page_size": bounded,
        "mature": "false",
        "license": ",".join(sorted(SAFE_LICENSES)),
    }

    timeout = httpx.Timeout(15.0, connect=8.0)
    async with httpx.AsyncClient(
        timeout=timeout,
        headers={"User-Agent": USER_AGENT},
    ) as client:
        response = None
        for attempt in range(3):
            try:
                response = await client.get(OPENVERSE_ENDPOINT, params=params)
            except Exception as exc:
                logger.warning("Openverse search failed: %s", exc)
                raise ImageSearchError(str(exc)) from exc
            if response.status_code != 429:
                break
            await asyncio.sleep(1.5 * (attempt + 1))
        else:
            raise ImageSearchError("Openverse rate limit reached")

    if response.status_code >= 400:
        raise ImageSearchError(f"Openverse returned HTTP {response.status_code}")

    try:
        payload = response.json()
    except ValueError as exc:
        raise ImageSearchError("Openverse returned invalid JSON") from exc

    candidates: list[ImageCandidate] = []
    for item in payload.get("results") or []:
        if not isinstance(item, dict):
            continue
        if item.get("mature"):
            continue
        url = str(item.get("url") or "").strip()
        if not url:
            continue
        license_tag = (item.get("license") or "").strip().lower()
        # Keep only license-safe images even if the API filter is relaxed.
        if license_tag not in SAFE_LICENSES:
            continue
        candidates.append(
            ImageCandidate(
                id=str(item.get("id") or ""),
                title=str(item.get("title") or "").strip(),
                url=url,
                thumbnail=item.get("thumbnail"),
                width=item.get("width"),
                height=item.get("height"),
                license=license_tag or None,
                license_url=item.get("license_url"),
                license_version=item.get("license_version"),
                creator=item.get("creator"),
                creator_url=item.get("creator_url"),
                source=item.get("source") or item.get("provider"),
                foreign_landing_url=item.get("foreign_landing_url"),
            )
        )
    return candidates


def _strip_html(value: str | None) -> str | None:
    if not value:
        return None
    import re as _re

    return _re.sub(r"\s+", " ", _re.sub(r"<[^>]+>", " ", value)).strip()


async def _wikimedia_page(
    search: str, limit: int
) -> list[ImageCandidate]:
    bounded = max(1, min(int(limit), 20))
    params = {
        "action": "query",
        "format": "json",
        "generator": "search",
        "gsrsearch": search,
        "gsrnamespace": 6,
        "gsrlimit": bounded,
        "prop": "imageinfo",
        "iiprop": "url|size|extmetadata",
        "iiurlwidth": 1600,
    }

    timeout = httpx.Timeout(15.0, connect=8.0)
    async with httpx.AsyncClient(
        timeout=timeout,
        headers={"User-Agent": USER_AGENT},
    ) as client:
        response = None
        for attempt in range(3):
            try:
                response = await client.get(WIKIMEDIA_API, params=params)
            except Exception as exc:
                logger.warning("Wikimedia search failed: %s", exc)
                raise ImageSearchError(str(exc)) from exc
            if response.status_code != 429:
                break
            await asyncio.sleep(1.5 * (attempt + 1))
        else:
            raise ImageSearchError("Wikimedia rate limit reached")

    if response.status_code >= 400:
        raise ImageSearchError(f"Wikimedia returned HTTP {response.status_code}")

    try:
        payload = response.json()
    except ValueError as exc:
        raise ImageSearchError("Wikimedia returned invalid JSON") from exc

    candidates: list[ImageCandidate] = []
    pages = (payload.get("query") or {}).get("pages") or {}
    for page in pages.values():
        if not isinstance(page, dict):
            continue
        imageinfo = (page.get("imageinfo") or [{}])[0]
        if not isinstance(imageinfo, dict):
            continue
        meta = imageinfo.get("extmetadata") or {}
        license_name = _map_wikimedia_license(
            (_strip_html((meta.get("LicenseShortName") or {}).get("value")))
        )
        if license_name not in SAFE_LICENSES:
            continue
        url = str(imageinfo.get("thumburl") or imageinfo.get("url") or "").strip()
        if not url:
            continue
        description_url = str(
            imageinfo.get("descriptionurl") or page.get("title") or ""
        )
        candidates.append(
            ImageCandidate(
                id=str(page.get("pageid") or page.get("title") or ""),
                title=str(page.get("title") or "").replace("File:", "").strip(),
                url=url,
                thumbnail=None,
                width=imageinfo.get("width"),
                height=imageinfo.get("height"),
                license=license_name,
                license_url=_strip_html(
                    (meta.get("LicenseUrl") or {}).get("value")
                ),
                license_version=None,
                creator=_strip_html((meta.get("Artist") or {}).get("value")),
                creator_url=None,
                source="wikimedia",
                foreign_landing_url=description_url or None,
            )
        )
    return candidates


async def search_wikimedia_images(
    query: str, page_size: int = 8
) -> list[ImageCandidate]:
    """Search Wikimedia Commons for license-safe images (no API key required)."""
    cleaned = (query or "").strip()
    if not cleaned:
        return []

    phrases = [cleaned]
    import re as _re

    tokens = _re.findall(r"[A-Za-z0-9'-]{2,}", cleaned.lower())
    tokens = sorted(
        {token for token in tokens if token not in _STOPWORDS and len(token) >= 3},
        key=len,
        reverse=True,
    )
    phrases.extend(tokens[:5])

    seen_phrases: set[str] = set()
    for phrase in phrases:
        if phrase in seen_phrases:
            continue
        seen_phrases.add(phrase)
        try:
            candidates = await _wikimedia_page(phrase, page_size)
        except ImageSearchError as exc:
            logger.warning("Wikimedia search failed for '%s': %s", phrase, exc)
            continue
        if candidates:
            return candidates

    return []
