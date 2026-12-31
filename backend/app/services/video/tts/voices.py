from typing import Any

GOOGLE_VOICES: list[dict[str, Any]] = [
    {
        "id": "en-US-Chirp3-HD-Charon",
        "label": "Charon — Male, steady news (Chirp 3 HD)",
        "provider": "google",
        "model_family": "Chirp 3 HD",
        "gender": "male",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 30.0,
    },
    {
        "id": "en-US-Chirp3-HD-Kore",
        "label": "Kore — Female, clear conversational (Chirp 3 HD)",
        "provider": "google",
        "model_family": "Chirp 3 HD",
        "gender": "female",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 30.0,
    },
    {
        "id": "en-US-Chirp3-HD-Puck",
        "label": "Puck — Male, upbeat conversational (Chirp 3 HD)",
        "provider": "google",
        "model_family": "Chirp 3 HD",
        "gender": "male",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 30.0,
    },
    {
        "id": "en-US-Chirp3-HD-Fenrir",
        "label": "Fenrir — Male, deep authoritative (Chirp 3 HD)",
        "provider": "google",
        "model_family": "Chirp 3 HD",
        "gender": "male",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 30.0,
    },
    {
        "id": "en-US-Chirp3-HD-Zephyr",
        "label": "Zephyr — Female, bright conversational (Chirp 3 HD)",
        "provider": "google",
        "model_family": "Chirp 3 HD",
        "gender": "female",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 30.0,
    },
    {
        "id": "en-US-Chirp3-HD-Leda",
        "label": "Leda — Female, calm explanatory (Chirp 3 HD)",
        "provider": "google",
        "model_family": "Chirp 3 HD",
        "gender": "female",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 30.0,
    },
    {
        "id": "en-US-Chirp3-HD-Aoede",
        "label": "Aoede — Female, warm storytelling (Chirp 3 HD)",
        "provider": "google",
        "model_family": "Chirp 3 HD",
        "gender": "female",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 30.0,
    },
    {
        "id": "en-US-Chirp3-HD-Orus",
        "label": "Orus — Male, confident broadcast (Chirp 3 HD)",
        "provider": "google",
        "model_family": "Chirp 3 HD",
        "gender": "male",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 30.0,
    },
    {
        "id": "en-US-Studio-O",
        "label": "Studio O — Female, broadcast news (Studio)",
        "provider": "google",
        "model_family": "Studio",
        "gender": "female",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 160.0,
    },
    {
        "id": "en-US-Studio-Q",
        "label": "Studio Q — Male, broadcast news (Studio)",
        "provider": "google",
        "model_family": "Studio",
        "gender": "male",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 160.0,
    },
]

EDGE_VOICES: list[dict[str, Any]] = [
    {
        "id": "en-US-AriaNeural",
        "label": "Aria — Female, fallback (Edge TTS)",
        "provider": "edge",
        "model_family": "Edge TTS",
        "gender": "female",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 0.0,
    },
    {
        "id": "en-US-GuyNeural",
        "label": "Guy — Male, fallback (Edge TTS)",
        "provider": "edge",
        "model_family": "Edge TTS",
        "gender": "male",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 0.0,
    },
    {
        "id": "en-US-JennyNeural",
        "label": "Jenny — Female, fallback (Edge TTS)",
        "provider": "edge",
        "model_family": "Edge TTS",
        "gender": "female",
        "language_code": "en-US",
        "cost_per_million_chars_usd": 0.0,
    },
]

TTS_VOICE_OPTIONS = GOOGLE_VOICES + EDGE_VOICES
GOOGLE_VOICE_IDS = {item["id"] for item in GOOGLE_VOICES}
EDGE_VOICE_IDS = {item["id"] for item in EDGE_VOICES}
ALL_VOICE_IDS = {item["id"] for item in TTS_VOICE_OPTIONS}


def voice_option(voice_id: str) -> dict[str, Any] | None:
    for item in TTS_VOICE_OPTIONS:
        if item["id"] == voice_id:
            return item
    return None


def google_voice_ids() -> set[str]:
    return GOOGLE_VOICE_IDS


def edge_voice_ids() -> set[str]:
    return EDGE_VOICE_IDS


def estimate_cost_usd(model_family: str, characters: int) -> float:
    if model_family == "Chirp 3 HD":
        return round(characters / 1_000_000 * 30.0, 6)
    if model_family == "Studio":
        return round(characters / 1_000_000 * 160.0, 6)
    return 0.0
