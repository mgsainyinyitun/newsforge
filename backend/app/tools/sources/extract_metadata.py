import json
import re
from datetime import datetime
from urllib.parse import urlparse

from bs4 import BeautifulSoup
from pydantic import BaseModel


class PageMetadata(BaseModel):
    url: str
    canonical_url: str | None = None
    title: str = ""
    publisher: str = ""
    published_at: str | None = None
    description: str | None = None
    source_type: str = "news"


def classify_source_type(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    if (
        host.endswith(".gov")
        or host.endswith(".gov.uk")
        or host.endswith(".edu")
        or ".gov." in host
        or ".edu." in host
    ):
        return "official"
    return "news"


def _meta_content(soup: BeautifulSoup, *, property_name: str | None = None, name: str | None = None) -> str | None:
    if property_name:
        tag = soup.find("meta", attrs={"property": property_name})
        if tag and tag.get("content"):
            return str(tag["content"]).strip()
    if name:
        tag = soup.find("meta", attrs={"name": name})
        if tag and tag.get("content"):
            return str(tag["content"]).strip()
    return None


def _extract_json_ld_date(soup: BeautifulSoup) -> str | None:
    for script in soup.find_all("script", attrs={"type": "application/ld+json"}):
        try:
            data = json.loads(script.string or "")
        except (TypeError, ValueError):
            continue

        items = data if isinstance(data, list) else [data]
        for item in items:
            if not isinstance(item, dict):
                continue
            for key in ("datePublished", "dateCreated", "uploadDate"):
                value = item.get(key)
                if isinstance(value, str) and value.strip():
                    return value.strip()
            graph = item.get("@graph")
            if isinstance(graph, list):
                for node in graph:
                    if not isinstance(node, dict):
                        continue
                    value = node.get("datePublished")
                    if isinstance(value, str) and value.strip():
                        return value.strip()
    return None


def extract_metadata(html: str, url: str) -> PageMetadata:
    soup = BeautifulSoup(html, "html.parser")

    title = (
        _meta_content(soup, property_name="og:title")
        or _meta_content(soup, name="twitter:title")
        or (soup.title.get_text(" ", strip=True) if soup.title else "")
    )

    canonical_tag = soup.find("link", attrs={"rel": "canonical"})
    canonical_url = None
    if canonical_tag and canonical_tag.get("href"):
        canonical_url = str(canonical_tag["href"]).strip()

    host = (urlparse(url).hostname or "").lower().removeprefix("www.")
    publisher = (
        _meta_content(soup, property_name="og:site_name")
        or _meta_content(soup, name="publisher")
        or host
    )

    published_at = (
        _meta_content(soup, property_name="article:published_time")
        or _meta_content(soup, property_name="og:published_time")
        or _meta_content(soup, name="date")
        or _meta_content(soup, name="pubdate")
        or _extract_json_ld_date(soup)
    )
    if published_at:
        published_at = re.sub(r"\s+", " ", published_at).strip()

    description = (
        _meta_content(soup, property_name="og:description")
        or _meta_content(soup, name="description")
    )

    return PageMetadata(
        url=url,
        canonical_url=canonical_url,
        title=re.sub(r"\s+", " ", title).strip()[:500],
        publisher=publisher[:300],
        published_at=published_at,
        description=description[:1000] if description else None,
        source_type=classify_source_type(url),
    )


def metadata_from_headers(url: str, content_type: str) -> PageMetadata:
    return PageMetadata(
        url=url,
        publisher=(urlparse(url).hostname or "").removeprefix("www."),
        source_type=classify_source_type(url),
    )
