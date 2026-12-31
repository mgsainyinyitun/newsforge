import asyncio
import re
from pathlib import Path

from app.schemas.video.delivery import DeliveryDirection
from app.services.video.tts.ssml_builder import split_speech_segments

SILENCE_RE = re.compile(r"silence_(start|end):\s*([0-9.]+)")
SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?…])\s+")


async def detect_silences(
    audio_path: Path,
    duration: float,
) -> list[tuple[float, float]]:
    try:
        proc = await asyncio.create_subprocess_exec(
            "ffmpeg",
            "-hide_banner",
            "-i",
            str(audio_path),
            "-af",
            "silencedetect=noise=-38dB:d=0.18",
            "-f",
            "null",
            "-",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        _, stderr = await proc.communicate()
        if proc.returncode != 0:
            return []
        text = (stderr or b"").decode("utf-8", errors="replace")
        events: list[tuple[str, float]] = []
        for match in SILENCE_RE.finditer(text):
            kind = match.group(1)
            value = float(match.group(2))
            events.append((kind, value))
        silences: list[tuple[float, float]] = []
        current_start: float | None = None
        for kind, value in events:
            if kind == "start":
                current_start = value
            elif kind == "end" and current_start is not None:
                start = max(0.0, current_start)
                end = min(duration, value)
                if end - start >= 0.18:
                    silences.append((start, end))
                current_start = None
        if current_start is not None:
            start = max(0.0, current_start)
            end = duration
            if end - start >= 0.18:
                silences.append((start, end))
        merged: list[tuple[float, float]] = []
        for start, end in sorted(silences):
            if merged and start <= merged[-1][1] + 0.05:
                merged[-1] = (merged[-1][0], max(merged[-1][1], end))
            else:
                merged.append((start, end))
        return merged
    except FileNotFoundError:
        return []
    except Exception:
        return []


def speech_intervals(
    duration: float,
    silences: list[tuple[float, float]],
) -> list[tuple[float, float]]:
    if duration <= 0:
        return []
    intervals: list[tuple[float, float]] = []
    cursor = 0.0
    for start, end in sorted(silences):
        start = max(0.0, min(duration, start))
        end = max(start, min(duration, end))
        if start > cursor:
            intervals.append((cursor, start))
        cursor = max(cursor, end)
    if cursor < duration:
        intervals.append((cursor, duration))
    return intervals or [(0.0, duration)]


def audio_time_for_speech_time(
    speech_time: float,
    intervals: list[tuple[float, float]],
) -> float:
    remaining = max(0.0, speech_time)
    for start, end in intervals:
        length = end - start
        if remaining <= length or length <= 0:
            return start + min(max(remaining, 0.0), length)
        remaining -= length
    if not intervals:
        return speech_time
    return intervals[-1][1]


def word_weight(text: str) -> int:
    tokens = re.findall(r"[A-Za-z0-9]+", text)
    if not tokens:
        return max(1, len(text.strip()))
    return sum(max(2, len(token)) for token in tokens)


def split_caption_chunks(text: str, max_words: int = 8, max_chars: int = 110) -> list[str]:
    sentences = [part.strip() for part in SENTENCE_SPLIT_RE.split(text.strip()) if part.strip()]
    chunks: list[str] = []
    for sentence in sentences:
        words = sentence.split()
        current: list[str] = []
        for word in words:
            candidate = " ".join(current + [word])
            if current and (
                len(current) >= max_words or len(candidate) > max_chars
            ):
                chunks.append(" ".join(current))
                current = [word]
            else:
                current.append(word)
        if current:
            chunks.append(" ".join(current))
    return chunks


def build_pause_aware_captions(
    narration: str,
    delivery: DeliveryDirection | None,
    duration: float,
    silences: list[tuple[float, float]],
) -> list[dict]:
    if duration <= 0:
        return []
    speech_segments = split_speech_segments(narration, delivery)
    phrase_units: list[str] = []
    for segment in speech_segments:
        phrase_units.extend(split_caption_chunks(segment.text))
    if not phrase_units:
        return []
    intervals = speech_intervals(duration, silences)
    speech_total = sum(max(0.0, end - start) for start, end in intervals)
    if speech_total <= 0:
        speech_total = duration
        intervals = [(0.0, duration)]
    weights = [word_weight(unit) for unit in phrase_units]
    total_weight = sum(weights) or 1
    cues: list[dict] = []
    cursor_speech = 0.0
    for unit, weight in zip(phrase_units, weights):
        start_speech = cursor_speech
        end_speech = cursor_speech + speech_total * (weight / total_weight)
        cursor_speech = end_speech
        start = audio_time_for_speech_time(start_speech, intervals)
        end = audio_time_for_speech_time(end_speech, intervals)
        cues.append(
            {
                "start": round(max(0.0, min(duration, start)), 3),
                "end": round(max(start + 0.25, min(duration, end)), 3),
                "text": unit,
            }
        )
    for index, cue in enumerate(cues):
        next_start = cues[index + 1]["start"] if index + 1 < len(cues) else duration
        if cue["end"] > next_start:
            cue["end"] = round(max(cue["start"] + 0.1, next_start), 3)
        if index + 1 < len(cues) and cues[index + 1]["start"] < cue["end"]:
            cues[index + 1]["start"] = cue["end"]
    if cues:
        cues[-1]["end"] = round(max(cues[-1]["end"], min(duration, cues[-1]["start"] + 0.25)), 3)
    return cues
