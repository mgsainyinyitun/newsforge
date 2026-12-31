from pathlib import Path
from uuid import uuid4

from app.core.config import settings
from app.schemas.video.delivery import DeliveryDirection, PauseCue
from app.services.video.tts.base import TTSUnavailableError
from app.services.video.tts.factory import create_provider
from app.services.video.tts.voices import voice_option

PREVIEW_TEXT = (
    "Here is the latest from Grey Box Media. The story is moving quickly, "
    "but the key facts are clear. Let's break down what happened, and why it matters."
)

PREVIEW_DELIVERY = DeliveryDirection(
    tone="conversational",
    pace="natural",
    pause_cues=[
        PauseCue(after="Here is the latest from Grey Box Media.", kind="short"),
        PauseCue(after="but the key facts are clear.", kind="medium"),
        PauseCue(after="Let's break down what happened,", kind="micro"),
    ],
)


async def synthesize_preview(
    *,
    provider_id: str,
    voice: str,
    speaking_rate: float,
    text: str | None = None,
) -> dict:
    option = voice_option(voice)
    if option is None:
        raise ValueError(f"Unsupported voice: {voice}")
    if option.get("provider") != provider_id:
        raise ValueError(
            f"Voice '{voice}' belongs to provider '{option.get('provider')}', "
            f"not '{provider_id}'"
        )
    provider = create_provider(provider_id)
    sample_text = (text or "").strip() or PREVIEW_TEXT
    delivery = PREVIEW_DELIVERY
    if text and text.strip():
        delivery = DeliveryDirection(
            tone="conversational",
            pace="natural",
            pause_cues=[],
        )
    destination = (
        Path(settings.media_root)
        / "videos"
        / "_tts_previews"
        / f"preview-{uuid4().hex}.mp3"
    )
    result = await provider.synthesize(
        sample_text,
        delivery,
        destination,
        voice=voice,
        language_code=option.get("language_code") or settings.video_tts_language_code,
        speaking_rate=float(speaking_rate),
    )
    return {
        "url": f"/media/videos/_tts_previews/{destination.name}",
        "provider": result.provider_label,
        "provider_id": result.provider_id,
        "model_family": result.model_family,
        "voice": result.voice,
        "duration_seconds": round(result.duration, 3),
        "characters": result.characters,
        "estimated_cost_usd": result.estimated_cost_usd,
        "license_type": result.license_type,
        "attribution": result.attribution,
    }
