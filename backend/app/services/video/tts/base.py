from pathlib import Path
from dataclasses import dataclass, field


@dataclass
class TTSResult:
    audio_path: Path
    duration: float
    provider_id: str
    provider_label: str
    model_family: str
    voice: str
    language_code: str
    speaking_rate: float
    characters: int
    estimated_cost_usd: float
    license_type: str
    attribution: str
    word_boundaries: list[dict] = field(default_factory=list)
    alignment_mode: str = "word_boundaries"
    metadata: dict = field(default_factory=dict)


class TTSUnavailableError(RuntimeError):
    pass
