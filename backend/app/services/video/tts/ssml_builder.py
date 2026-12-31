from dataclasses import dataclass
from xml.sax.saxutils import escape

from app.schemas.video.delivery import DeliveryDirection, PauseCue

PAUSE_MS: dict[str, int] = {
    "micro": 120,
    "short": 300,
    "medium": 550,
    "long": 900,
    "breath": 650,
}

PACE_MULTIPLIERS: dict[str, float] = {
    "slow": 0.9,
    "measured": 0.95,
    "natural": 1.0,
    "brisk": 1.05,
}


@dataclass(frozen=True)
class SpeechSegment:
    text: str
    pause_after_ms: int = 0


def parse_delivery(value) -> DeliveryDirection | None:
    if value is None:
        return None
    if isinstance(value, DeliveryDirection):
        return value
    if isinstance(value, dict):
        return DeliveryDirection.model_validate(value)
    return None


def sanitize_delivery(
    value,
    narration: str,
) -> tuple[DeliveryDirection | None, list[str]]:
    delivery = parse_delivery(value)
    if delivery is None:
        return None, []
    dropped: list[str] = []
    valid: list[PauseCue] = []
    cursor = 0
    for cue in delivery.pause_cues:
        index = narration.find(cue.after, cursor)
        if index == -1:
            dropped.append(cue.after)
            continue
        end = index + len(cue.after)
        valid.append(cue)
        cursor = end
    return (
        DeliveryDirection(
            tone=delivery.tone,
            pace=delivery.pace,
            pause_cues=valid,
        ),
        dropped,
    )


def pace_rate_multiplier(delivery: DeliveryDirection | None) -> float:
    if delivery is None:
        return 1.0
    return PACE_MULTIPLIERS.get(delivery.pace, 1.0)


def effective_speaking_rate(
    base_rate: float,
    delivery: DeliveryDirection | None,
) -> float:
    return round(max(0.75, min(1.3, float(base_rate) * pace_rate_multiplier(delivery))), 3)


def pause_ms(kind: str) -> int:
    return PAUSE_MS.get(kind, PAUSE_MS["short"])


def estimated_pause_seconds(delivery: DeliveryDirection | None) -> float:
    if delivery is None:
        return 0.0
    return sum(pause_ms(cue.kind) for cue in delivery.pause_cues) / 1000.0


def split_speech_segments(
    narration: str,
    delivery: DeliveryDirection | None,
) -> list[SpeechSegment]:
    cues = list(delivery.pause_cues) if delivery is not None else []
    segments: list[SpeechSegment] = []
    cursor = 0
    for cue in cues:
        index = narration.find(cue.after, cursor)
        if index == -1:
            continue
        end = index + len(cue.after)
        text = narration[cursor:end].strip()
        if text:
            segments.append(SpeechSegment(text=text, pause_after_ms=pause_ms(cue.kind)))
        elif segments:
            previous = segments[-1]
            segments[-1] = SpeechSegment(
                text=previous.text,
                pause_after_ms=previous.pause_after_ms + pause_ms(cue.kind),
            )
        cursor = end
    tail = narration[cursor:].strip()
    if tail:
        segments.append(SpeechSegment(text=tail, pause_after_ms=0))
    if segments:
        last = segments[-1]
        segments[-1] = SpeechSegment(text=last.text, pause_after_ms=0)
    if not segments and narration.strip():
        segments.append(SpeechSegment(text=narration.strip(), pause_after_ms=0))
    return segments


def build_ssml(
    narration: str,
    delivery: DeliveryDirection | None,
    *,
    speaking_rate: float,
) -> str:
    segments = split_speech_segments(narration, delivery)
    parts = ["<speak>"]
    for segment in segments:
        parts.append(escape(segment.text))
        if segment.pause_after_ms > 0:
            parts.append(f'<break time="{segment.pause_after_ms}ms"/>')
    parts.append("</speak>")
    return "".join(parts)


def count_ssml_characters(ssml: str) -> int:
    return len(ssml)
