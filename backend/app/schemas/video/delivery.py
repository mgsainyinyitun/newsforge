from typing import Literal

from pydantic import BaseModel, Field

DeliveryTone = Literal[
    "conversational",
    "authoritative",
    "calm",
    "urgent",
    "warm",
    "analytical",
]
DeliveryPace = Literal["slow", "measured", "natural", "brisk"]
PauseKind = Literal["micro", "short", "medium", "long", "breath"]


class PauseCue(BaseModel):
    after: str = Field(min_length=1, max_length=300)
    kind: PauseKind = "short"


class DeliveryDirection(BaseModel):
    tone: DeliveryTone = "conversational"
    pace: DeliveryPace = "natural"
    pause_cues: list[PauseCue] = Field(default_factory=list, max_length=24)
