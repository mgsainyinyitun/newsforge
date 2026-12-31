import asyncio
import os
from pathlib import Path

from app.core.config import settings
from app.schemas.video.delivery import DeliveryDirection
from app.services.video.tts.audio_utils import audio_duration
from app.services.video.tts.base import TTSResult, TTSUnavailableError
from app.services.video.tts.ssml_builder import (
    build_ssml,
    count_ssml_characters,
    sanitize_delivery,
)
from app.services.video.tts.voices import estimate_cost_usd, voice_option


def google_credentials_path() -> str:
    configured = os.getenv("GOOGLE_APPLICATION_CREDENTIALS", "").strip()
    if configured and Path(configured).is_file():
        return configured
    directory = (
        Path(configured).parent
        if configured
        else Path("/run/secrets/google-tts")
    )
    if directory.is_dir():
        candidates = sorted(
            path for path in directory.glob("*.json") if path.is_file()
        )
        if len(candidates) == 1:
            return str(candidates[0])
    return configured


def google_tts_configured() -> bool:
    path = google_credentials_path()
    if path:
        return Path(path).is_file()
    return False


class GoogleTTSProvider:
    provider_id = "google"
    provider_label = "Google Cloud TTS"
    model_family = "Google Cloud TTS"
    license_type = "Google Cloud Text-to-Speech terms"

    def __init__(self):
        try:
            from google.cloud import texttospeech
        except Exception as exc:
            raise TTSUnavailableError(
                "google-cloud-texttospeech is not installed"
            ) from exc
        credentials_path = google_credentials_path()
        if not credentials_path or not Path(credentials_path).is_file():
            raise TTSUnavailableError(
                "Google Cloud TTS credentials JSON was not found at "
                "GOOGLE_APPLICATION_CREDENTIALS or in its mounted folder"
            )
        os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = credentials_path
        self._texttospeech = texttospeech
        self._client = self._make_client(texttospeech)

    def _make_client(self, texttospeech):
        endpoint = (settings.google_tts_api_endpoint or "").strip()
        try:
            if endpoint:
                return texttospeech.TextToSpeechClient(
                    client_options={"api_endpoint": endpoint}
                )
            return texttospeech.TextToSpeechClient()
        except Exception as exc:
            raise TTSUnavailableError(f"Unable to initialize Google TTS client: {exc}") from exc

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
        sanitized, _ = sanitize_delivery(delivery, narration)
        ssml = build_ssml(narration, sanitized, speaking_rate=speaking_rate)
        characters = count_ssml_characters(ssml)
        option = voice_option(voice) or {}
        family = option.get("model_family") or (
            "Studio" if "-Studio-" in voice else "Chirp 3 HD"
        )
        destination.parent.mkdir(parents=True, exist_ok=True)
        texttospeech = self._texttospeech
        request_input = texttospeech.SynthesisInput(ssml=ssml)
        voice_params = texttospeech.VoiceSelectionParams(
            language_code=language_code or option.get("language_code") or "en-US",
            name=voice,
        )
        audio_config = texttospeech.AudioConfig(
            audio_encoding=texttospeech.AudioEncoding.MP3,
            speaking_rate=float(speaking_rate),
        )
        try:
            response = await asyncio.to_thread(
                self._client.synthesize_speech,
                request={
                    "input": request_input,
                    "voice": voice_params,
                    "audio_config": audio_config,
                },
            )
        except Exception as exc:
            raise RuntimeError(f"Google TTS request failed: {exc}") from exc
        audio = getattr(response, "audio_content", None)
        if not audio:
            raise RuntimeError("Google TTS returned no audio")
        destination.write_bytes(audio)
        duration = await audio_duration(destination)
        if duration is None:
            duration = max(1.0, len(narration.split()) / 2.6)
        cost = estimate_cost_usd(family, characters)
        return TTSResult(
            audio_path=destination,
            duration=duration,
            provider_id=self.provider_id,
            provider_label=f"Google Cloud TTS ({family})",
            model_family=family,
            voice=voice,
            language_code=language_code,
            speaking_rate=float(speaking_rate),
            characters=characters,
            estimated_cost_usd=cost,
            license_type=self.license_type,
            attribution=f"Google Cloud Text-to-Speech voice: {voice}",
            word_boundaries=[],
            alignment_mode="pause_aware_silence_detection",
            metadata={
                "ssml": ssml,
                "delivery_pause_cues": len(sanitized.pause_cues) if sanitized else 0,
            },
        )
