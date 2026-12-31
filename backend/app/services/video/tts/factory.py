from app.services.video.tts.base import TTSUnavailableError
from app.services.video.tts.edge import EdgeTTSProvider
from app.services.video.tts.google import GoogleTTSProvider, google_tts_configured
from app.services.video.tts.voices import (
    ALL_VOICE_IDS,
    EDGE_VOICES,
    EDGE_VOICE_IDS,
    GOOGLE_VOICES,
    GOOGLE_VOICE_IDS,
    TTS_VOICE_OPTIONS,
    estimate_cost_usd,
    voice_option,
)


def create_provider(provider_id: str):
    if provider_id == "edge":
        return EdgeTTSProvider()
    if provider_id == "google":
        return GoogleTTSProvider()
    raise ValueError(f"Unsupported TTS provider: {provider_id}")
