from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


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


class TTSVoicePreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: Literal["google", "edge"] = "google"
    voice: str = Field(min_length=3, max_length=120)
    speaking_rate: float = Field(default=1.0, ge=0.75, le=1.3)
    text: str | None = Field(default=None, max_length=600)
