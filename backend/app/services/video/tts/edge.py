from pathlib import Path

from app.schemas.video.delivery import DeliveryDirection
from app.services.video.tts.audio_utils import audio_duration
from app.services.video.tts.base import TTSResult
from app.services.video.tts.ssml_builder import sanitize_delivery

TICKS_PER_SECOND = 10_000_000


def _safe_text(value) -> str:
    import re

    return re.sub(r"\s+", " ", str(value or "")).strip()


class EdgeTTSProvider:
    provider_id = "edge"
    provider_label = "Edge TTS"
    model_family = "Edge TTS"
    license_type = "Microsoft Edge TTS terms"

    async def synthesize(
        self,
        narration: str,
        delivery: DeliveryDirection | None,
        destination: Path,
        *,
        voice: str,
        language_code: str,
        speaking_rate: float,
    ) -> TTSResult:
        import edge_tts

        sanitized, _ = sanitize_delivery(delivery, narration)
        destination.parent.mkdir(parents=True, exist_ok=True)
        rate = f"{round((float(speaking_rate) - 1.0) * 100):+d}%"
        communicate = edge_tts.Communicate(
            narration,
            voice,
            rate=rate,
            boundary="WordBoundary",
        )
        audio = bytearray()
        raw_boundaries: list[dict] = []
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio":
                audio.extend(chunk.get("data") or b"")
            elif chunk.get("type") == "WordBoundary":
                offset = float(chunk.get("offset") or 0) / TICKS_PER_SECOND
                duration = float(chunk.get("duration") or 0) / TICKS_PER_SECOND
                raw_boundaries.append(
                    {
                        "start": offset,
                        "end": offset + max(duration, 0.01),
                        "text": _safe_text(chunk.get("text")),
                    }
                )
        if not audio:
            raise RuntimeError("Edge TTS returned no audio")
        destination.write_bytes(bytes(audio))
        duration = await audio_duration(destination)
        if duration is None:
            duration = max(
                [item["end"] for item in raw_boundaries] + [len(narration.split()) / 2.6, 1.0]
            )
        return TTSResult(
            audio_path=destination,
            duration=duration,
            provider_id=self.provider_id,
            provider_label=self.provider_label,
            model_family=self.model_family,
            voice=voice,
            language_code=language_code,
            speaking_rate=float(speaking_rate),
            characters=0,
            estimated_cost_usd=0.0,
            license_type=self.license_type,
            attribution=f"Edge TTS voice: {voice}",
            word_boundaries=raw_boundaries,
            alignment_mode="word_boundaries",
            metadata={"delivery_pause_cues": len(sanitized.pause_cues) if sanitized else 0},
        )
