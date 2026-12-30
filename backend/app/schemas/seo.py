from pydantic import BaseModel, Field


class SEOResult(BaseModel):
    seo_title: str
    seo_description: str
    slug: str
    tags: list[str] = Field(default_factory=list)
    category: str
    social_description: str
    search_intent: str
    internal_links: list[str] = Field(default_factory=list)
    schema_type: str = "NewsArticle"
