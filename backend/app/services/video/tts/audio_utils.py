import asyncio
import json
from pathlib import Path


async def audio_duration(path: Path) -> float | None:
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


async def concat_audio(scene_files: list[Path], output: Path) -> bool:
    if not scene_files:
        return False
    output.parent.mkdir(parents=True, exist_ok=True)
    list_file = output.parent / "concat-list.txt"
    list_file.write_text(
        "\n".join(f"file '{path.as_posix()}'" for path in scene_files) + "\n",
        encoding="utf-8",
    )
    base_args = [
        "ffmpeg",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        str(list_file),
    ]
    attempts = [
        [
            "-af",
            "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(output),
        ],
        [
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(output),
        ],
    ]
    for extra in attempts:
        try:
            proc = await asyncio.create_subprocess_exec(
                *base_args,
                *extra,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            await proc.communicate()
            if output.is_file() and output.stat().st_size > 0:
                return True
        except FileNotFoundError:
            return False
        except Exception:
            continue
    return False
