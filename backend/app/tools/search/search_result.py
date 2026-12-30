from pydantic import BaseModel


class SearchResult(BaseModel):
    title: str
    url: str
    snippet: str = ""
    publisher: str | None = None
    published_at: str | None = None


class SearchProviderError(Exception):
    pass
