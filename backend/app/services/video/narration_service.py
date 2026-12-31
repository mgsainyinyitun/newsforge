import hashlib
import re
from pathlib import Path
from uuid import UUID

from sqlalchemy import delete

from app.core.config import settings
from app.models import Video, VideoAsset, VideoStoryboard
from app.schemas.video.delivery import DeliveryDirection
from app.services.settings_service import get_effective_settings
from app.services.video.tts.alignment import (
    build_pause_aware_captions,
    detect_silences,
)
from app.services.video.tts.audio_utils import concat_audio
from app.services.video.tts.base import TTSResult
from app.services.video.tts.factory import create_provider
from app.services.video.tts.ssml_builder import (
    effective_speaking_rate,
    sanitize_delivery,
)
from app.services.video.video_service import (
    get_video_detail,
    iso,
    set_video_status,
    utcnow,
)

DEFAULT_EDGE_VOICE = "en-US-AriaNeural"
DEFAULT_GOOGLE_VOICE = "en-US-Chirp3-HD-Charon"


def _safe_text(value) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def _format_srt_time(seconds: float) -> str:
    millis = max(0, round(seconds * 1000))
    hours, remainder = divmod(millis, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    secs, millis = divmod(remainder, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def _format_vtt_time(seconds: float) -> str:
    millis = max(0, round(seconds * 1000))
    hours, remainder = divmod(millis, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    secs, millis = divmod(remainder, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d}.{millis:03d}"


def _write_srt(cues: list[dict], path: Path) -> None:
    lines: list[str] = []
    for index, cue in enumerate(cues, start=1):
        lines.append(str(index))
        lines.append(
            f"{_format_srt_time(cue['start'])} --> {_format_srt_time(cue['end'])}"
        )
        lines.append(cue["text"])
        lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")


def _write_vtt(cues: list[dict], path: Path) -> None:
    lines = ["WEBVTT", ""]
    for index, cue in enumerate(cues, start=1):
        lines.append(str(index))
        lines.append(
            f"{_format_vtt_time(cue['start'])} --> {_format_vtt_time(cue['end'])}"
        )
        lines.append(cue["text"])
        lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")


def _captions_from_boundaries(
    narration: str, boundaries: list[dict], duration: float
) -> list[dict]:
    words = [b for b in boundaries if _safe_text(b.get("text"))]
    if not words:
        text = _safe_text(narration)
        if not text:
            return []
        tokens = text.split()
        chunks = [" ".join(tokens[i : i + 9]) for i in range(0, len(tokens), 9)]
        if not chunks:
            return []
        step = max(duration / len(chunks), 0.4)
        return [
            {
                "start": round(index * step, 3),
                "end": round(min(duration, (index + 1) * step), 3),
                "text": chunk,
            }
            for index, chunk in enumerate(chunks)
        ]

    cues: list[dict] = []
    current: list[dict] = []
    for boundary in words:
        current.append(boundary)
        start = current[0]["start"]
        end = boundary["end"]
        text = " ".join(item["text"] for item in current)
        if len(current) >= 8 or (end - start) >= 4.0 or len(text) >= 110:
            cues.append(
                {
                    "start": round(start, 3),
                    "end": round(max(start + 0.35, min(duration, end + 0.18)), 3),
                    "text": text,
                }
            )
            current = []
    if current:
        start = current[0]["start"]
        end = max(current[-1]["end"], start + 0.35)
        cues.append(
            {
                "start": round(start, 3),
                "end": round(min(duration, end + 0.18), 3),
                "text": " ".join(item["text"] for item in current),
            }
        )
    if cues:
        cues[-1]["end"] = round(max(cues[-1]["end"], duration), 3)
    return cues


async def _captions_for_result(
    narration_text: str,
    delivery: DeliveryDirection | None,
    result: TTSResult,
) -> list[dict]:
    if result.alignment_mode == "word_boundaries" and result.word_boundaries:
        return _captions_from_boundaries(
            narration_text, result.word_boundaries, result.duration
        )
    silences = await detect_silences(result.audio_path, result.duration)
    return build_pause_aware_captions(
        narration_text, delivery, result.duration, silences
    )


async def _concat_audio(scene_files: list[Path], output: Path) -> bool:
    return await concat_audio(scene_files, output)


def _unique_join(values: list[str]) -> str:
    seen: list[str] = []
    for value in values:
        if value and value not in seen:
            seen.append(value)
    return ", ".join(seen)


async def generate_narration(video_id: UUID, actor: str | None = None) -> dict:
    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        video = await session.get(Video, video_id)
        if video is None:
            raise ValueError("Video not found")
        if not video.current_storyboard_id:
            raise ValueError("Generate a storyboard before narration")
        storyboard = await session.get(VideoStoryboard, video.current_storyboard_id)
        if storyboard is None:
            raise ValueError("Current storyboard not found")
        data = dict(storyboard.storyboard_data or {})
        scenes = list(data.get("scenes") or [])
        if not scenes:
            raise ValueError("Storyboard has no scenes")
        effective = await get_effective_settings(session)
        requested_provider = str(effective.get("video_tts_provider") or "google")
        google_voice = str(
            effective.get("video_tts_google_voice") or DEFAULT_GOOGLE_VOICE
        )
        edge_voice = str(effective.get("video_tts_edge_voice") or DEFAULT_EDGE_VOICE)
        base_rate = float(effective.get("video_tts_speaking_rate") or 1.0)
        fallback_enabled = bool(effective.get("video_tts_fallback_enabled", True))
        language_code = settings.video_tts_language_code or "en-US"
        fallback_used = False
        fallback_reason: str | None = None
        try:
            provider = create_provider(requested_provider)
        except Exception as exc:
            if requested_provider == "google" and fallback_enabled:
                provider = create_provider("edge")
                fallback_used = True
                fallback_reason = f"Google TTS unavailable: {exc}"
            else:
                raise RuntimeError(
                    f"TTS provider '{requested_provider}' is unavailable: {exc}"
                ) from exc
        voice = google_voice if provider.provider_id == "google" else edge_voice
        message = (
            f"Generating narration for '{video.title}' using "
            f"{provider.provider_label} ({voice})"
        )
        if fallback_used:
            message += " via Edge TTS fallback"
        await set_video_status(
            session,
            video,
            "NARRATION",
            event_type="video.narration_requested",
            message=message,
            details={
                "video_id": str(video.id),
                "provider": provider.provider_id,
                "voice": voice,
                "requested_provider": requested_provider,
                "fallback_used": fallback_used,
                "fallback_reason": fallback_reason,
                "actor": actor,
            },
        )
        await session.commit()

    video_dir = Path(settings.media_root) / "videos" / str(video_id)
    narration_dir = video_dir / "narration"
    subtitle_dir = video_dir / "subtitles"
    narration_dir.mkdir(parents=True, exist_ok=True)
    subtitle_dir.mkdir(parents=True, exist_ok=True)

    scene_files: list[Path] = []
    scene_results: list[TTSResult] = []
    updated_scenes: list[dict] = []
    all_cues: list[dict] = []
    cursor = 0.0
    for index, scene in enumerate(scenes, start=1):
        narration_text = _safe_text(scene.get("narration"))
        if not narration_text:
            raise ValueError(f"Scene {index} has no narration")
        delivery, _dropped = sanitize_delivery(scene.get("delivery"), narration_text)
        if delivery is None:
            delivery = DeliveryDirection()
        scene_rate = effective_speaking_rate(base_rate, delivery)
        filename = f"scene-{index:03d}.mp3"
        audio_path = narration_dir / filename
        try:
            result = await provider.synthesize(
                narration_text,
                delivery,
                audio_path,
                voice=voice,
                language_code=language_code,
                speaking_rate=scene_rate,
            )
        except Exception as exc:
            if provider.provider_id == "google" and fallback_enabled:
                fallback_used = True
                fallback_reason = (
                    f"Google TTS failed on scene {index}: {exc}"
                )
                provider = create_provider("edge")
                voice = edge_voice
                result = await provider.synthesize(
                    narration_text,
                    delivery,
                    audio_path,
                    voice=voice,
                    language_code=language_code,
                    speaking_rate=scene_rate,
                )
            else:
                raise RuntimeError(
                    f"Narration failed for scene {index} with "
                    f"{provider.provider_label}: {exc}"
                ) from exc
        local_cues = await _captions_for_result(narration_text, delivery, result)
        global_cues = [
            {
                "start": round(cursor + cue["start"], 3),
                "end": round(cursor + cue["end"], 3),
                "text": cue["text"],
            }
            for cue in local_cues
        ]
        all_cues.extend(global_cues)
        updated = dict(scene)
        updated["scene_number"] = index
        updated["duration_seconds"] = round(result.duration, 3)
        updated["start_seconds"] = round(cursor, 3)
        updated["audio_file"] = filename
        updated["audio_storage_key"] = f"/media/videos/{video_id}/narration/{filename}"
        updated["delivery"] = delivery.model_dump(mode="json")
        updated["captions"] = local_cues
        updated["audio_provider"] = result.provider_label
        updated["audio_voice"] = result.voice
        updated["audio_alignment"] = result.alignment_mode
        updated_scenes.append(updated)
        scene_files.append(audio_path)
        scene_results.append(result)
        cursor += result.duration

    complete_audio = narration_dir / "narration.mp3"
    complete_ok = await _concat_audio(scene_files, complete_audio)

    srt_path = subtitle_dir / "captions.srt"
    vtt_path = subtitle_dir / "captions.vtt"
    _write_srt(all_cues, srt_path)
    _write_vtt(all_cues, vtt_path)

    provider_labels = [item.provider_label for item in scene_results]
    provider_ids = [item.provider_id for item in scene_results]
    model_families = [item.model_family for item in scene_results]
    voices = [item.voice for item in scene_results]
    alignment_modes = [item.alignment_mode for item in scene_results]
    total_characters = sum(item.characters for item in scene_results)
    total_cost = round(sum(item.estimated_cost_usd for item in scene_results), 6)
    license_types = [item.license_type for item in scene_results]
    attributions = [item.attribution for item in scene_results]
    provider_label = _unique_join(provider_labels)
    voice_label = _unique_join(voices)
    family_label = _unique_join(model_families)
    alignment_label = _unique_join(alignment_modes)

    async with AsyncSessionLocal() as session:
        video = await session.get(Video, video_id)
        storyboard = (
            await session.get(VideoStoryboard, video.current_storyboard_id)
            if video and video.current_storyboard_id
            else None
        )
        if video is None or storyboard is None:
            raise ValueError("Video or storyboard disappeared during narration")
        data = dict(storyboard.storyboard_data or {})
        data["scenes"] = updated_scenes
        data["total_duration_seconds"] = round(cursor, 3)
        data["audio"] = {
            "voice": voice_label,
            "voices": voices,
            "provider": provider_label,
            "providers": provider_labels,
            "provider_ids": _unique_join(provider_ids),
            "model_family": family_label,
            "language_code": language_code,
            "speaking_rate": base_rate,
            "characters": total_characters,
            "estimated_cost_usd": total_cost,
            "fallback_used": fallback_used,
            "fallback_reason": fallback_reason,
            "alignment": alignment_label,
            "license_type": _unique_join(license_types),
            "attribution": _unique_join(attributions),
            "complete_file": complete_audio.name if complete_ok else None,
            "complete_storage_key": (
                f"/media/videos/{video_id}/narration/narration.mp3"
                if complete_ok
                else None
            ),
            "subtitles_srt": f"/media/videos/{video_id}/subtitles/captions.srt",
            "subtitles_vtt": f"/media/videos/{video_id}/subtitles/captions.vtt",
            "generated_at": iso(utcnow()),
            "segments": len(scene_files),
            "captions": len(all_cues),
        }
        storyboard.storyboard_data = data

        await session.execute(
            delete(VideoAsset).where(
                VideoAsset.video_id == video.id,
                VideoAsset.asset_type.in_(["audio", "subtitle"]),
            )
        )
        for path, result in zip(scene_files, scene_results):
            session.add(
                VideoAsset(
                    video_id=video.id,
                    asset_type="audio",
                    storage_key=f"/media/videos/{video.id}/narration/{path.name}",
                    provider=result.provider_label,
                    license_type=result.license_type,
                    attribution=result.attribution,
                    checksum=hashlib.sha256(path.read_bytes()).hexdigest(),
                )
            )
        if complete_ok:
            session.add(
                VideoAsset(
                    video_id=video.id,
                    asset_type="audio",
                    storage_key=f"/media/videos/{video.id}/narration/{complete_audio.name}",
                    provider=provider_label,
                    license_type=_unique_join(license_types),
                    attribution=_unique_join(attributions),
                    checksum=hashlib.sha256(complete_audio.read_bytes()).hexdigest(),
                )
            )
        for asset_type, path in (("subtitle", srt_path), ("subtitle", vtt_path)):
            session.add(
                VideoAsset(
                    video_id=video.id,
                    asset_type=asset_type,
                    storage_key=f"/media/videos/{video.id}/subtitles/{path.name}",
                    provider="Grey Box",
                    license_type="Internal",
                    attribution=f"Generated from {alignment_label} timing",
                    checksum=hashlib.sha256(path.read_bytes()).hexdigest(),
                )
            )

        family_suffix = (
            f" ({family_label})"
            if family_label and family_label not in provider_label
            else ""
        )
        fallback_suffix = " — Edge TTS fallback used" if fallback_used else ""
        await set_video_status(
            session,
            video,
            "ASSET_PREPARATION",
            event_type="video.narration_ready",
            message=(
                f"Narration and subtitles generated with {provider_label}"
                f"{family_suffix} ({cursor:.1f}s, {len(all_cues)} captions)"
                f"{fallback_suffix}"
            ),
            details={
                "provider": provider_label,
                "provider_ids": _unique_join(provider_ids),
                "model_family": family_label,
                "voice": voice_label,
                "voices": voices,
                "language_code": language_code,
                "speaking_rate": base_rate,
                "characters": total_characters,
                "estimated_cost_usd": total_cost,
                "fallback_used": fallback_used,
                "fallback_reason": fallback_reason,
                "alignment": alignment_label,
                "duration_seconds": round(cursor, 3),
                "scene_count": len(updated_scenes),
                "captions": len(all_cues),
                "complete_audio": complete_ok,
                "actor": actor,
            },
        )
        await session.commit()
        return await get_video_detail(session, video.id) or {}
