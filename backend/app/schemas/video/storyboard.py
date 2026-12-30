from typing import Literal

from pydantic import BaseModel, Field

VisualType = Literal[
    "headline",
    "illustration",
    "timeline",
    "chart",
    "map",
    "quote",
    "text",
    "closing",
]

TransitionType = Literal["fade", "slide", "zoom", "none"]

IllustrationKey = Literal[
    "human_presenter",
    "human_at_computer",
    "data_center",
    "ai_chip",
    "election_desk",
    "storm_map",
    "courtroom",
    "market_floor",
    "laboratory",
    "city_skyline",
    "mobile_phone",
    "generic",
]

CharacterType = Literal[
    "presenter",
    "reporter",
    "engineer",
    "voter",
    "official",
    "scientist",
    "analyst",
    "robot",
]

PropType = Literal[
    "laptop",
    "desktop",
    "server",
    "phone",
    "ballot_box",
    "chart",
    "document",
    "microphone",
    "camera",
    "globe",
    "shield",
    "chip",
    "cloud",
    "storm",
    "money",
    "court",
    "building",
    "magnifying_glass",
]

SettingType = Literal[
    "studio",
    "office",
    "data_center",
    "election",
    "weather",
    "city",
    "laboratory",
    "court",
    "market",
    "generic",
]

MoodType = Literal["neutral", "serious", "alarming", "hopeful", "analytical"]


class StoryboardScene(BaseModel):
    scene_number: int = Field(ge=1)
    duration_seconds: int = Field(gt=0, le=60)
    visual_type: VisualType
    illustration_key: IllustrationKey = "generic"
    characters: list[CharacterType] = Field(default_factory=list, max_length=4)
    props: list[PropType] = Field(default_factory=list, max_length=8)
    setting: SettingType = "generic"
    mood: MoodType = "neutral"
    narration: str = Field(min_length=1, max_length=6000)
    on_screen_text: str | None = Field(default=None, max_length=300)
    visual_instructions: str = Field(min_length=1, max_length=3000)
    transition: TransitionType = "fade"
    source_claim_ids: list[str] = Field(default_factory=list)


class Storyboard(BaseModel):
    format: Literal["SHORT", "LONG"]
    width: int = Field(gt=0, le=4096)
    height: int = Field(gt=0, le=4096)
    fps: int = Field(default=30, ge=1, le=60)
    scenes: list[StoryboardScene] = Field(min_length=1, max_length=40)
