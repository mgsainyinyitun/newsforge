from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.video.delivery import DeliveryDirection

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
    "press_conference",
    "cyber_attack",
    "healthcare",
    "climate_summit",
    "market_crash",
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
    "developer",
    "executive",
    "trader",
    "doctor",
    "judge",
    "activist",
    "citizen",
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
    "gavel",
    "scales",
    "newspaper",
    "briefcase",
    "lock",
    "wifi",
    "heart",
    "flask",
    "microscope",
    "plane",
    "factory",
    "solar_panel",
    "social_post",
    "megaphone",
    "trophy",
    "warning",
    "robot_arm",
    "money_bag",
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
    "newsroom",
    "hospital",
    "factory",
    "cyber",
    "protest",
    "generic",
]

MoodType = Literal["neutral", "serious", "alarming", "hopeful", "analytical"]
CharacterAction = Literal[
    "talking",
    "presenting",
    "pointing",
    "thinking",
    "typing",
    "reporting",
    "explaining",
    "shocked",
    "listening",
    "celebrating",
]
CameraMove = Literal["push_in", "pull_out", "pan_left", "pan_right", "static"]
FxType = Literal[
    "particles",
    "data_stream",
    "light_rays",
    "pulse_rings",
    "speed_lines",
    "glitch",
    "none",
]


class StoryboardScene(BaseModel):
    scene_number: int = Field(ge=1)
    duration_seconds: int = Field(gt=0, le=60)
    visual_type: VisualType
    illustration_key: IllustrationKey = "generic"
    characters: list[CharacterType] = Field(default_factory=list, max_length=4)
    props: list[PropType] = Field(default_factory=list, max_length=8)
    setting: SettingType = "generic"
    mood: MoodType = "neutral"
    character_actions: list[CharacterAction] = Field(default_factory=list, max_length=4)
    camera_move: CameraMove = "push_in"
    fx: list[FxType] = Field(default_factory=list, max_length=3)
    narration: str = Field(min_length=1, max_length=6000)
    delivery: DeliveryDirection | None = None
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
