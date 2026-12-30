from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class PublicArticleSummary(BaseModel):
    id: UUID
    title: str
    slug: str
    summary: str | None = None
    category: str | None = None
    category_label: str
    seo_title: str | None = None
    seo_description: str | None = None
    featured_image_url: str | None = None
    published_at: datetime | None = None
    updated_at: datetime | None = None
    reading_time_minutes: int = Field(ge=1)
    tags: list[str] = Field(default_factory=list)
    author: str = "NewsForge Editorial Team"


class PublicArticleDetail(PublicArticleSummary):
    content: dict[str, Any] = Field(default_factory=dict)
    source_urls: list[str] = Field(default_factory=list)
    image_metadata: dict[str, Any] | None = None


class PublicArticleList(BaseModel):
    items: list[PublicArticleSummary]
    page: int = Field(ge=1)
    limit: int = Field(ge=1)
    total: int = Field(ge=0)
    total_pages: int = Field(ge=0)


class PublicCategory(BaseModel):
    slug: str
    name: str
    short_name: str
    description: str
    count: int
    aliases: list[str] = Field(default_factory=list)


class PublicCategoryList(BaseModel):
    items: list[PublicCategory]


class PublicCategoryArticles(PublicArticleList):
    category: PublicCategory
