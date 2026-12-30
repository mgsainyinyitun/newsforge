import hashlib
import re

from urllib.parse import (
    parse_qsl,
    urlencode,
    urlsplit,
    urlunsplit,
)

from bs4 import BeautifulSoup


TRACKING_PREFIXES = (
    "utm_",
)

TRACKING_PARAMETERS = {
    "fbclid",
    "gclid",
    "mc_cid",
    "mc_eid",
}


def normalize_url(url: str) -> str:
    """
    Normalize an article URL for duplicate detection.
    """

    parts = urlsplit(url.strip())

    if parts.scheme.lower() not in {"http", "https"}:
        raise ValueError("Unsupported URL scheme")

    if not parts.hostname:
        raise ValueError("URL must contain a hostname")

    hostname = parts.hostname.lower()

    if parts.port:
        netloc = f"{hostname}:{parts.port}"
    else:
        netloc = hostname

    query_items = []

    for key, value in parse_qsl(parts.query, keep_blank_values=True):
        key_lower = key.lower()

        if key_lower in TRACKING_PARAMETERS:
            continue

        if any(
            key_lower.startswith(prefix)
            for prefix in TRACKING_PREFIXES
        ):
            continue

        query_items.append((key, value))

    normalized_query = urlencode(query_items, doseq=True)

    path = parts.path or "/"

    return urlunsplit(
        (
            parts.scheme.lower(),
            netloc,
            path,
            normalized_query,
            "",
        )
    )


def clean_html(value: str | None) -> str | None:
    if not value:
        return None

    soup = BeautifulSoup(value, "html.parser")

    text = soup.get_text(" ", strip=True)

    return re.sub(r"\s+", " ", text).strip() or None


def calculate_content_hash(
    title: str,
    summary: str | None,
) -> str:
    """
    Create a deterministic fingerprint.

    This is useful for later duplicate and similarity analysis.
    """

    normalized = f"{title.strip().lower()} {summary or ''}"
    normalized = re.sub(r"\s+", " ", normalized)

    return hashlib.sha256(
        normalized.encode("utf-8")
    ).hexdigest()
