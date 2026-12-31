from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.video.storyboard import (
    CameraMove,
    CharacterAction,
    CharacterType,
    FxType,
    MoodType,
    PropType,
    SettingType,
)

LookOutfit = Literal[
    "blazer", "hoodie", "suit", "coat", "robe", "vest", "sweater", "casual"
]
LookHair = Literal["short", "bob", "bun", "curly", "bald", "long", "side"]
LookAccent = Literal["blue", "orange", "green", "red", "beige", "navy"]
ShotTransition = Literal["cut", "fade", "slide", "zoom"]
PropMotion = Literal[
    "float", "pop", "pulse", "spin", "slide_left", "slide_right",
    "drop", "shake", "grow", "drift",
]
CharacterEntrance = Literal["slide_left", "slide_right", "pop", "fade", "none"]
CharacterGaze = Literal["camera", "left", "right", "up", "down"]


class CharacterLook(BaseModel):
    outfit: LookOutfit | None = None
    hair_style: LookHair | None = None
    glasses: bool | None = None
    facial_hair: bool | None = None
    accent: LookAccent | None = None


class TimedCharacterAction(BaseModel):
    action: CharacterAction
    start_seconds: float = Field(ge=0, le=120)
    end_seconds: float | None = Field(default=None, ge=0, le=120)
    intensity: float = Field(default=1.0, ge=0.5, le=1.5)


class CharacterPlan(BaseModel):
    role: CharacterType
    look: CharacterLook | None = None
    x_percent: float = Field(default=50, ge=0, le=100)
    bottom_percent: float = Field(default=8, ge=0, le=80)
    scale: float = Field(default=1.0, ge=0.5, le=2.0)
    entrance: CharacterEntrance = "slide_left"
    entrance_seconds: float = Field(default=0.45, ge=0, le=3)
    emotion: MoodType = "neutral"
    talking: bool = True
    gaze: CharacterGaze = "camera"
    actions: list[TimedCharacterAction] = Field(default_factory=list, max_length=8)


class PropPlan(BaseModel):
    prop: PropType
    x_percent: float = Field(default=50, ge=-10, le=110)
    y_percent: float = Field(default=30, ge=-10, le=110)
    scale: float = Field(default=1.0, ge=0.4, le=2.5)
    enter_seconds: float = Field(default=0.3, ge=0, le=120)
    exit_seconds: float | None = Field(default=None, ge=0, le=120)
    motion: PropMotion = "pop"
    speed: float = Field(default=1.0, ge=0.4, le=2.5)


class ShotPlan(BaseModel):
    shot_number: int = Field(ge=1)
    start_seconds: float = Field(ge=0, le=120)
    end_seconds: float = Field(gt=0, le=120)
    setting: SettingType = "generic"
    camera_move: CameraMove = "push_in"
    fx: list[FxType] = Field(default_factory=list, max_length=3)
    characters: list[CharacterPlan] = Field(min_length=1, max_length=3)
    props: list[PropPlan] = Field(default_factory=list, max_length=6)
    transition_in: ShotTransition = "cut"
    action_summary: str = Field(min_length=1, max_length=300)

    @model_validator(mode="after")
    def _valid_timing(self):
        if self.end_seconds <= self.start_seconds:
            self.end_seconds = self.start_seconds + 1.0
        return self


class SceneEditPlan(BaseModel):
    scene_number: int = Field(ge=1)
    scene_theme: str = Field(min_length=1, max_length=200)
    shots: list[ShotPlan] = Field(min_length=1, max_length=4)


class VideoEditPlan(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    creative_direction: str = Field(min_length=1, max_length=2000)
    scenes: list[SceneEditPlan] = Field(min_length=1, max_length=40)
