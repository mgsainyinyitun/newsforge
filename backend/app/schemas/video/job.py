from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class VideoCreateRequest(BaseModel):
    article_id: UUID
    formats: list[Literal["SHORT", "LONG"]] = Field(
        default_factory=lambda: ["SHORT", "LONG"]
    )


class VideoRenderRequest(BaseModel):
    render_type: Literal["preview", "final"] = "preview"


class VideoApprovalRequest(BaseModel):
    render_id: UUID | None = None
    comments: str | None = Field(default=None, max_length=4000)
