from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, HttpUrl, Field


class SourceCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    base_url: HttpUrl
    feed_url: HttpUrl

    source_type: Literal[
        "rss",
        "api",
        "website",
        "official",
    ] = "rss"

    language: str = Field(default="en", max_length=10)


class SourceResponse(BaseModel):
    id: UUID
    name: str
    base_url: str
    feed_url: str | None
    source_type: str
    language: str
    is_active: bool
    reliability_score: int
    last_status: str | None
    last_fetched_at: datetime | None
    last_error: str | None

    model_config = ConfigDict(from_attributes=True)


class NewsItemResponse(BaseModel):
    id: UUID
    source_id: UUID
    title: str
    url: str
    canonical_url: str
    summary: str | None
    author: str | None
    category: str | None
    language: str | None = None
    published_at: datetime | None
    fetched_at: datetime

    model_config = ConfigDict(from_attributes=True)


class IngestionRunResponse(BaseModel):
    id: UUID
    source_id: UUID | None
    task_id: str | None
    status: str
    fetched_count: int
    inserted_count: int
    duplicate_count: int
    error_count: int
    error_message: str | None
    started_at: datetime
    finished_at: datetime | None

    model_config = ConfigDict(from_attributes=True)
