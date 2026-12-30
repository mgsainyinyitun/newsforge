import asyncio
import hashlib
import json
import re
from pathlib import Path
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Article, Video, VideoAsset, VideoStoryboard
from app.services.video.video_service import (
    get_video_detail,
    iso,
    set_video_status,
    utcnow,
)

DEFAULT_VOICE = "en-US-AriaNeural"
TICKS_PER_SECOND = 10_000_000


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


async def _audio_duration(path: Path) -> float | None:
    try:
        proc = await asyncio.create_subprocess_exec(
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "json",
            str(path),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, _ = await proc.communicate()
        if proc.returncode != 0:
            return None
        payload = json.loads((stdout or b"{}").decode("utf-8", errors="replace"))
        duration = float((payload.get("format") or {}).get("duration") or 0)
        return duration if duration > 0 else None
    except FileNotFoundError:
        return None
    except Exception:
        return None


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


async def _synthesize_scene(
    text: str,
    destination: Path,
    *,
    voice: str,
) -> tuple[list[dict], float]:
    import edge_tts

    destination.parent.mkdir(parents=True, exist_ok=True)
    communicate = edge_tts.Communicate(text, voice, boundary="WordBoundary")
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
    duration = await _audio_duration(destination)
    if duration is None:
        duration = max(
            [item["end"] for item in raw_boundaries] + [len(text.split()) / 2.6, 1.0]
        )
    return raw_boundaries, duration


async def _concat_audio(scene_files: list[Path], output: Path) -> bool:
    if not scene_files:
        return False
    output.parent.mkdir(parents=True, exist_ok=True)
    list_file = output.parent / "concat-list.txt"
    list_file.write_text(
        "\n".join(f"file '{path.as_posix()}'" for path in scene_files) + "\n",
        encoding="utf-8",
    )
    try:
        proc = await asyncio.create_subprocess_exec(
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(list_file),
            "-c",
            "copy",
            str(output),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        await proc.communicate()
        return proc.returncode == 0 and output.is_file() and output.stat().st_size > 0
    except FileNotFoundError:
        return False


async def generate_narration(video_id: UUID, actor: str | None = None) -> dict:
    from app.db.session import AsyncSessionLocal

    voice = settings.video_tts_voice or DEFAULT_VOICE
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
        article = await session.get(Article, video.article_id)
        await set_video_status(
            session,
            video,
            "NARRATION",
            event_type="video.narration_requested",
            message=f"Generating narration for '{video.title}' using Edge TTS ({voice})",
            details={"video_id": str(video.id), "voice": voice, "actor": actor},
        )
        await session.commit()

    video_dir = Path(settings.media_root) / "videos" / str(video_id)
    narration_dir = video_dir / "narration"
    subtitle_dir = video_dir / "subtitles"
    narration_dir.mkdir(parents=True, exist_ok=True)
    subtitle_dir.mkdir(parents=True, exist_ok=True)

    scene_files: list[Path] = []
    updated_scenes: list[dict] = []
    all_cues: list[dict] = []
    cursor = 0.0
    for index, scene in enumerate(scenes, start=1):
        narration_text = _safe_text(scene.get("narration"))
        if not narration_text:
            raise ValueError(f"Scene {index} has no narration")
        filename = f"scene-{index:03d}.mp3"
        audio_path = narration_dir / filename
        boundaries, duration = await _synthesize_scene(
            narration_text, audio_path, voice=voice
        )
        local_cues = _captions_from_boundaries(
            narration_text, boundaries, duration
        )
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
        updated["duration_seconds"] = round(duration, 3)
        updated["start_seconds"] = round(cursor, 3)
        updated["audio_file"] = filename
        updated["audio_storage_key"] = f"/media/videos/{video_id}/narration/{filename}"
        updated["captions"] = local_cues
        updated_scenes.append(updated)
        scene_files.append(audio_path)
        cursor += duration

    complete_audio = narration_dir / "narration.mp3"
    complete_ok = await _concat_audio(scene_files, complete_audio)

    srt_path = subtitle_dir / "captions.srt"
    vtt_path = subtitle_dir / "captions.vtt"
    _write_srt(all_cues, srt_path)
    _write_vtt(all_cues, vtt_path)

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
            "voice": voice,
            "provider": "Edge TTS",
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
        for index, path in enumerate(scene_files, start=1):
            session.add(
                VideoAsset(
                    video_id=video.id,
                    asset_type="audio",
                    storage_key=f"/media/videos/{video.id}/narration/{path.name}",
                    provider="Edge TTS",
                    license_type="Microsoft Edge TTS terms",
                    attribution=f"Edge TTS voice: {voice}",
                    checksum=hashlib.sha256(path.read_bytes()).hexdigest(),
                )
            )
        if complete_ok:
            session.add(
                VideoAsset(
                    video_id=video.id,
                    asset_type="audio",
                    storage_key=f"/media/videos/{video.id}/narration/{complete_audio.name}",
                    provider="Edge TTS",
                    license_type="Microsoft Edge TTS terms",
                    attribution=f"Edge TTS voice: {voice}",
                    checksum=hashlib.sha256(complete_audio.read_bytes()).hexdigest(),
                )
            )
        for asset_type, path in (("subtitle", srt_path), ("subtitle", vtt_path)):
            session.add(
                VideoAsset(
                    video_id=video.id,
                    asset_type=asset_type,
                    storage_key=f"/media/videos/{video.id}/subtitles/{path.name}",
                    provider="NewsForge",
                    license_type="Internal",
                    attribution="Generated from Edge TTS timing",
                    checksum=hashlib.sha256(path.read_bytes()).hexdigest(),
                )
            )

        await set_video_status(
            session,
            video,
            "ASSET_PREPARATION",
            event_type="video.narration_ready",
            message=f"Narration and subtitles generated ({cursor:.1f}s, {len(all_cues)} captions)",
            details={
                "voice": voice,
                "duration_seconds": round(cursor, 3),
                "scene_count": len(updated_scenes),
                "captions": len(all_cues),
                "complete_audio": complete_ok,
                "actor": actor,
            },
        )
        await session.commit()
        return await get_video_detail(session, video.id) or {}
