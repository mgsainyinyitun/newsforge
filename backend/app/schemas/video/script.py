from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.video.delivery import DeliveryDirection


class ScriptSegment(BaseModel):
    segment_number: int = Field(ge=1)
    narration: str = Field(min_length=1, max_length=6000)
    estimated_duration_seconds: int = Field(gt=0, le=120)
    delivery: DeliveryDirection | None = None
    source_claim_ids: list[str] = Field(default_factory=list)


class VideoScript(BaseModel):
    title: str = Field(min_length=3, max_length=300)
    format: Literal["SHORT", "LONG"]
    language: str = Field(default="en", max_length=10)
    target_duration_seconds: int = Field(ge=15, le=420)
    hook: str = Field(min_length=1, max_length=2000)
    delivery: DeliveryDirection | None = None
    segments: list[ScriptSegment] = Field(min_length=1, max_length=40)
    closing_text: str = Field(default="", max_length=2000)
    source_urls: list[str] = Field(default_factory=list, max_length=20)
