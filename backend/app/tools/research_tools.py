import logging
from datetime import datetime, timezone
from uuid import UUID

from agents import function_tool

from app.core.exceptions import PageFetchError, URLValidationError
from app.tools.search.search_result import SearchProviderError
from app.tools.search.web_search import search_web as provider_search_web
from app.tools.sources.database_tools import get_story_sources as db_get_story_sources
from app.tools.sources.database_tools import search_database as db_search_database
from app.tools.sources.extract_metadata import extract_metadata as extract_page_metadata
from app.tools.sources.extract_text import extract_evidence_passages, extract_main_text
from app.tools.sources.fetch_page import FetchedPage, fetch_page

logger = logging.getLogger(__name__)


class ResearchToolset:
    def __init__(
        self,
        *,
        story_id: str | UUID | None,
        max_sources: int = 5,
        max_search_calls: int = 5,
        max_read_chars: int = 8000,
    ):
        self.story_id = str(story_id) if story_id else None
        self.max_sources = max(1, int(max_sources))
        self.max_read_calls = self.max_sources + 2
        self.max_search_calls = max(1, int(max_search_calls))
        self.max_read_chars = max(1000, int(max_read_chars))
        self.search_calls = 0
        self.read_calls = 0
        self.pages: dict[str, FetchedPage] = {}

    async def _fetch(self, url: str) -> FetchedPage:
        cleaned = (url or "").strip()
        if cleaned in self.pages:
            return self.pages[cleaned]
        if self.read_calls >= self.max_read_calls:
            raise PageFetchError(
                f"Page read limit reached ({self.max_read_calls}); use the pages already retrieved"
            )
        page = await fetch_page(cleaned)
        self.read_calls += 1
        self.pages[cleaned] = page
        return page

    async def search_web(self, query: str, max_results: int = 5) -> dict:
        if not query or not query.strip():
            return {"error": "Query is required", "results": []}
        if self.search_calls >= self.max_search_calls:
            return {
                "error": f"Search limit reached ({self.max_search_calls}); use existing results",
                "results": [],
            }
        self.search_calls += 1
        try:
            results = await provider_search_web(query.strip(), max_results=max_results)
        except SearchProviderError as exc:
            logger.warning("Research search failed: %s", exc)
            return {"error": str(exc), "results": []}
        except Exception as exc:
            logger.exception("Unexpected search failure")
            return {"error": f"Search failed: {exc}", "results": []}

        return {
            "query": query.strip(),
            "results": [result.model_dump() for result in results],
            "note": "Search snippets are leads only, not verified evidence. Read pages before citing them.",
        }

    async def read_url(self, url: str, max_chars: int = 6000) -> dict:
        try:
            page = await self._fetch(url)
            metadata = extract_page_metadata(page.text, page.final_url)
            text = extract_main_text(page.text, max_chars=self.max_read_chars)
            return {
                "url": page.url,
                "final_url": page.final_url,
                "status_code": page.status_code,
                "title": metadata.title,
                "publisher": metadata.publisher,
                "published_at": metadata.published_at,
                "description": metadata.description,
                "canonical_url": metadata.canonical_url,
                "source_type": metadata.source_type,
                "accessed_at": datetime.now(timezone.utc).isoformat(),
                "truncated": page.truncated,
                "text": text[: max(500, min(int(max_chars), self.max_read_chars))],
                "note": "Only cite facts and excerpts actually present in this fetched text.",
            }
        except (URLValidationError, PageFetchError) as exc:
            logger.info("Rejected read_url %s: %s", url, exc)
            return {"error": str(exc), "url": url}
        except Exception as exc:
            logger.exception("Unexpected page read failure")
            return {"error": f"Could not read page: {exc}", "url": url}

    async def extract_metadata(self, url: str) -> dict:
        try:
            page = await self._fetch(url)
            metadata = extract_page_metadata(page.text, page.final_url)
            data = metadata.model_dump()
            data["final_url"] = page.final_url
            data["accessed_at"] = datetime.now(timezone.utc).isoformat()
            return data
        except (URLValidationError, PageFetchError) as exc:
            return {"error": str(exc), "url": url}
        except Exception as exc:
            return {"error": f"Could not extract metadata: {exc}", "url": url}

    async def extract_evidence(self, url: str, claim: str, max_passages: int = 5) -> dict:
        try:
            page = await self._fetch(url)
            metadata = extract_page_metadata(page.text, page.final_url)
            text = extract_main_text(page.text, max_chars=self.max_read_chars * 2)
            passages = extract_evidence_passages(
                text,
                claim,
                max_passages=max(1, min(int(max_passages), 8)),
            )
            return {
                "url": page.final_url,
                "title": metadata.title,
                "publisher": metadata.publisher,
                "published_at": metadata.published_at,
                "source_type": metadata.source_type,
                "accessed_at": datetime.now(timezone.utc).isoformat(),
                "passages": passages,
                "found_relevant_passages": bool(passages),
            }
        except (URLValidationError, PageFetchError) as exc:
            return {"error": str(exc), "url": url}
        except Exception as exc:
            return {"error": f"Could not extract evidence: {exc}", "url": url}

    async def search_database(self, query: str, limit: int = 8) -> dict:
        try:
            results = await db_search_database(query, limit=limit)
            return {"results": results}
        except Exception as exc:
            logger.exception("Database search failed")
            return {"error": str(exc), "results": []}

    async def get_story_sources(self) -> dict:
        if not self.story_id:
            return {"error": "No story is attached to this run", "sources": []}
        try:
            return await db_get_story_sources(self.story_id)
        except Exception as exc:
            logger.exception("Story source lookup failed")
            return {"error": str(exc), "sources": []}

    def build_tools(self) -> list:
        toolset = self

        @function_tool
        async def search_web(query: str, max_results: int = 5) -> dict:
            """Search the public web for news reporting, official announcements and primary sources.

            Results include titles, URLs and snippets. Snippets are leads only and must not be
            treated as verified evidence. Read the actual page before citing it.
            """
            return await toolset.search_web(query, max_results=max_results)

        @function_tool
        async def read_url(url: str, max_chars: int = 6000) -> dict:
            """Fetch and read a permitted public web page.

            Returns page metadata and extracted main text. Private/internal network URLs are
            blocked. Only cite facts and excerpts actually present in the returned text.
            """
            return await toolset.read_url(url, max_chars=max_chars)

        @function_tool
        async def extract_metadata(url: str) -> dict:
            """Extract title, publisher, publication date, canonical URL and source type from a public page."""
            return await toolset.extract_metadata(url)

        @function_tool
        async def extract_evidence(url: str, claim: str, max_passages: int = 5) -> dict:
            """Find passages on an already-fetched (or fetchable) public page that support or contradict a claim."""
            return await toolset.extract_evidence(url, claim, max_passages=max_passages)

        @function_tool
        async def search_database(query: str, limit: int = 8) -> dict:
            """Search previously collected RSS news items in the internal database for related reporting."""
            return await toolset.search_database(query, limit=limit)

        @function_tool
        async def get_story_sources() -> dict:
            """Retrieve the original story details and the RSS news items linked to this story."""
            return await toolset.get_story_sources()

        return [
            search_web,
            read_url,
            extract_metadata,
            extract_evidence,
            search_database,
            get_story_sources,
        ]
