import asyncio
import json
from pathlib import Path


async def probe_video(path: Path) -> dict:
    proc = await asyncio.create_subprocess_exec(
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration,size,format_name",
        "-show_entries",
        "stream=codec_type,codec_name,width,height,pix_fmt",
        "-of",
        "json",
        str(path),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await proc.communicate()
    if proc.returncode != 0:
        raise ValueError(
            f"ffprobe failed for {path.name}: "
            + (stderr or b"").decode("utf-8", errors="replace")[:500]
        )
    data = json.loads((stdout or b"{}").decode("utf-8", errors="replace"))
    streams = data.get("streams") or []
    video_stream = next(
        (stream for stream in streams if stream.get("codec_type") == "video"), None
    )
    audio_stream = next(
        (stream for stream in streams if stream.get("codec_type") == "audio"), None
    )
    fmt = data.get("format") or {}
    return {
        "duration_seconds": float(fmt.get("duration") or 0),
        "size_bytes": int(fmt.get("size") or path.stat().st_size),
        "format_name": fmt.get("format_name"),
        "video": video_stream,
        "audio": audio_stream,
    }


async def run_technical_qa(
    path: Path,
    *,
    expected_width: int,
    expected_height: int,
    expected_duration_seconds: float | None = None,
    require_audio: bool = True,
) -> dict:
    checks: dict[str, dict] = {}
    errors: list[str] = []

    if not path.is_file():
        return {
            "ok": False,
            "errors": ["Video file does not exist"],
            "checks": {},
            "metadata": {},
        }
    if path.stat().st_size < 10_000:
        errors.append("Video file is unexpectedly small")
    checks["file_exists"] = {
        "ok": path.is_file(),
        "size_bytes": path.stat().st_size if path.is_file() else 0,
    }

    try:
        info = await probe_video(path)
    except Exception as exc:
        errors.append(str(exc))
        return {
            "ok": False,
            "errors": errors,
            "checks": checks,
            "metadata": {},
        }

    video = info.get("video") or {}
    audio = info.get("audio") or {}
    width = int(video.get("width") or 0)
    height = int(video.get("height") or 0)
    checks["video_stream"] = {
        "ok": bool(video and video.get("codec_name")),
        "codec": video.get("codec_name"),
        "width": width,
        "height": height,
    }
    if not video:
        errors.append("No video stream found")
    if width != expected_width or height != expected_height:
        errors.append(
            f"Dimensions mismatch: expected {expected_width}x{expected_height}, got {width}x{height}"
        )

    checks["audio_stream"] = {
        "ok": bool(audio and audio.get("codec_name")) if require_audio else True,
        "codec": audio.get("codec_name"),
    }
    if require_audio and not audio:
        errors.append("No narration audio stream found")

    duration = float(info.get("duration_seconds") or 0)
    checks["duration"] = {
        "ok": duration > 0,
        "duration_seconds": round(duration, 3),
        "expected_duration_seconds": expected_duration_seconds,
    }
    if duration <= 0:
        errors.append("Video has no positive duration")
    elif expected_duration_seconds:
        tolerance = max(2.5, expected_duration_seconds * 0.08)
        if abs(duration - expected_duration_seconds) > tolerance:
            errors.append(
                f"Duration {duration:.1f}s deviates from narration "
                f"{expected_duration_seconds:.1f}s by more than {tolerance:.1f}s"
            )

    return {
        "ok": not errors,
        "errors": errors,
        "checks": checks,
        "metadata": info,
    }
