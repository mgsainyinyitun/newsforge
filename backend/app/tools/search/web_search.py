import asyncio
import logging
from urllib.parse import urlparse

from app.tools.search.base import SearchProvider
from app.tools.search.search_result import SearchProviderError, SearchResult

logger = logging.getLogger(__name__)


class DDGSSearchProvider(SearchProvider):
    async def search(self, query: str, max_results: int = 5) -> list[SearchResult]:
        from ddgs import DDGS

        bounded_results = max(1, min(int(max_results), 10))

        def _run() -> list[dict]:
            ddgs = DDGS()
            return ddgs.text(query, max_results=bounded_results)

        try:
            raw_results = await asyncio.to_thread(_run)
        except Exception as exc:
            logger.warning("Search provider failed: %s", exc)
            raise SearchProviderError(f"Search provider unavailable: {exc}") from exc

        results: list[SearchResult] = []
        for item in raw_results or []:
            url = item.get("href") or item.get("url") or item.get("link")
            title = item.get("title") or ""
            if not url:
                continue
            host = (urlparse(url).hostname or "").removeprefix("www.")
            results.append(
                SearchResult(
                    title=str(title).strip()[:500],
                    url=str(url).strip(),
                    snippet=str(item.get("body") or item.get("snippet") or "").strip()[:1500],
                    publisher=host or None,
                    published_at=item.get("published") or item.get("date"),
                )
            )
        return results


search_provider: SearchProvider = DDGSSearchProvider()


async def search_web(query: str, max_results: int = 5) -> list[SearchResult]:
    return await search_provider.search(query, max_results=max_results)
