from datetime import datetime, timezone
from urllib.parse import urljoin, urlparse

import httpx
from pydantic import BaseModel

from app.core.exceptions import PageFetchError, URLValidationError
from app.tools.validation.url_validator import validate_public_url

MAX_REDIRECTS = 3
MAX_RESPONSE_BYTES = 2_000_000
DEFAULT_TIMEOUT_SECONDS = 12.0

ALLOWED_CONTENT_TYPES = (
    "text/html",
    "application/xhtml+xml",
    "text/plain",
    "application/json",
    "application/xml",
    "text/xml",
    "application/rss+xml",
    "application/atom+xml",
)

REDIRECT_STATUSES = {301, 302, 303, 307, 308}


class FetchedPage(BaseModel):
    url: str
    final_url: str
    status_code: int
    content_type: str
    text: str
    bytes_read: int
    truncated: bool
    fetched_at: datetime


async def fetch_page(
    url: str,
    *,
    timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
    max_bytes: int = MAX_RESPONSE_BYTES,
) -> FetchedPage:
    current_url = url.strip()
    headers = {
        "User-Agent": "GreyBoxMedia/0.1 (editorial research; public pages only)",
        "Accept": "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.1",
    }
    timeout = httpx.Timeout(timeout_seconds, connect=5.0)

    async with httpx.AsyncClient(
        follow_redirects=False,
        timeout=timeout,
        headers=headers,
    ) as client:
        for redirect_number in range(MAX_REDIRECTS + 1):
            try:
                current_url = await validate_public_url(current_url)
            except URLValidationError:
                raise

            try:
                async with client.stream("GET", current_url) as response:
                    if response.status_code in REDIRECT_STATUSES:
                        location = response.headers.get("location")
                        if not location:
                            raise PageFetchError("Redirect without a location header")
                        if redirect_number >= MAX_REDIRECTS:
                            raise PageFetchError("Too many redirects")
                        current_url = urljoin(current_url, location)
                        continue

                    if response.status_code >= 400:
                        raise PageFetchError(
                            f"Page returned HTTP {response.status_code}"
                        )

                    content_type_header = response.headers.get("content-type", "")
                    content_type = content_type_header.split(";")[0].strip().lower()
                    if content_type and not any(
                        content_type == allowed
                        or content_type.startswith(allowed + ";")
                        for allowed in ALLOWED_CONTENT_TYPES
                    ):
                        raise PageFetchError(
                            f"Unsupported content type: {content_type}"
                        )

                    chunks: list[bytes] = []
                    total = 0
                    truncated = False
                    async for chunk in response.aiter_bytes():
                        if not chunk:
                            continue
                        remaining = max_bytes - total
                        if len(chunk) > remaining:
                            chunks.append(chunk[:remaining])
                            total = max_bytes
                            truncated = True
                            break
                        chunks.append(chunk)
                        total += len(chunk)

                    raw = b"".join(chunks)
                    encoding = response.encoding or "utf-8"
                    text = raw.decode(encoding, errors="replace")

                    return FetchedPage(
                        url=url.strip(),
                        final_url=current_url,
                        status_code=response.status_code,
                        content_type=content_type or "text/html",
                        text=text,
                        bytes_read=total,
                        truncated=truncated,
                        fetched_at=datetime.now(timezone.utc),
                    )
            except httpx.TimeoutException as exc:
                raise PageFetchError("Request timed out") from exc
            except httpx.HTTPError as exc:
                raise PageFetchError(f"Request failed: {exc}") from exc

    raise PageFetchError("Too many redirects")
