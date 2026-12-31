import base64
import hashlib
import mimetypes
from pathlib import Path
from uuid import UUID

import httpx
from sqlalchemy import func, select

from app.core.config import settings
from app.models import Article, Video, VideoRender, VideoStoryboard
from app.services.video.narration_service import _concat_audio
from app.services.video.qa_service import run_technical_qa
from app.services.video.video_service import (
    FORMAT_CONFIG,
    get_video_detail,
    log_video_event,
    set_video_status,
    utcnow,
)


def _cover_data_uri(article: Article | None) -> str | None:
    if article is None or not article.featured_image_url:
        return None
    url = article.featured_image_url
    if not url.startswith("/media/"):
        return None
    path = Path(settings.media_root) / url.removeprefix("/media/")
    try:
        if not path.is_file() or path.stat().st_size > 4 * 1024 * 1024:
            return None
        mime = mimetypes.guess_type(path.name)[0] or "image/jpeg"
        encoded = base64.b64encode(path.read_bytes()).decode("ascii")
        return f"data:{mime};base64,{encoded}"
    except Exception:
        return None


def _clean_props_scene(scene: dict, edit_scene: dict | None = None) -> dict:
    return {
        "scene_number": int(scene.get("scene_number") or 0),
        "duration_seconds": float(scene.get("duration_seconds") or 0),
        "start_seconds": scene.get("start_seconds"),
        "visual_type": scene.get("visual_type") or "text",
        "illustration_key": scene.get("illustration_key") or "generic",
        "characters": scene.get("characters") or [],
        "props": scene.get("props") or [],
        "setting": scene.get("setting") or "generic",
        "mood": scene.get("mood") or "neutral",
        "character_actions": scene.get("character_actions") or [],
        "camera_move": scene.get("camera_move") or "push_in",
        "fx": scene.get("fx") or [],
        "narration": scene.get("narration") or "",
        "on_screen_text": scene.get("on_screen_text"),
        "visual_instructions": scene.get("visual_instructions") or "",
        "transition": scene.get("transition") or "fade",
        "captions": scene.get("captions") or [],
        "edit": edit_scene,
    }


def _render_props(
    video: Video,
    storyboard: VideoStoryboard,
    article: Article | None,
    *,
    width: int,
    height: int,
) -> dict:
    data = storyboard.storyboard_data or {}
    edit_plan = data.get("edit_plan") or {}
    edit_scenes = {
        int(item.get("scene_number") or 0): item
        for item in (edit_plan.get("scenes") or [])
        if isinstance(item, dict)
    }
    scenes = [
        _clean_props_scene(
            scene,
            edit_scenes.get(int(scene.get("scene_number") or 0)),
        )
        for scene in (data.get("scenes") or [])
    ]
    return {
        "video_id": str(video.id),
        "title": video.title,
        "format": video.format,
        "width": width,
        "height": height,
        "fps": video.fps or 30,
        "scenes": scenes,
        "total_duration_seconds": data.get("total_duration_seconds")
        or sum(scene["duration_seconds"] for scene in scenes),
        "cover_image": _cover_data_uri(article),
        "brand": "GREY BOX",
    }


async def _run_ffmpeg(args: list[str]) -> None:
    import asyncio

    proc = await asyncio.create_subprocess_exec(
        *args,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await proc.communicate()
    if proc.returncode != 0:
        raise RuntimeError(
            "ffmpeg failed: "
            + (stderr or b"").decode("utf-8", errors="replace")[-1200:]
        )


async def _mux_narration(silent_video: Path, audio: Path, output: Path) -> None:
    await _run_ffmpeg(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(silent_video),
            "-i",
            str(audio),
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
            str(output),
        ]
    )


async def render_video(
    video_id: UUID,
    *,
    render_type: str = "preview",
    actor: str | None = None,
) -> dict:
    from app.db.session import AsyncSessionLocal

    if render_type not in {"preview", "final"}:
        raise ValueError("render_type must be preview or final")

    async with AsyncSessionLocal() as session:
        video = await session.get(Video, video_id)
        if video is None:
            raise ValueError("Video not found")
        if video.status == "PUBLISHED":
            raise ValueError("Published videos cannot be re-rendered")
        if not video.current_storyboard_id:
            raise ValueError("Generate a storyboard and narration before rendering")
        storyboard = await session.get(VideoStoryboard, video.current_storyboard_id)
        if storyboard is None:
            raise ValueError("Current storyboard not found")
        article = await session.get(Article, video.article_id)
        data = dict(storyboard.storyboard_data or {})
        audio_info = data.get("audio") or {}
        video_dir = Path(settings.media_root) / "videos" / str(video.id)
        narration_dir = video_dir / "narration"
        complete_audio = narration_dir / str(
            audio_info.get("complete_file") or "narration.mp3"
        )
        if not complete_audio.is_file():
            scene_files = [
                narration_dir / str(scene.get("audio_file"))
                for scene in (data.get("scenes") or [])
                if scene.get("audio_file")
            ]
            if not scene_files:
                raise ValueError("Generate narration before rendering")
            await _concat_audio(scene_files, complete_audio)
        if not complete_audio.is_file():
            raise ValueError("Complete narration audio is missing; regenerate narration")

        cfg = FORMAT_CONFIG[video.format]
        logical_width = int(video.width)
        logical_height = int(video.height)
        output_scale = 0.5 if render_type == "preview" else 1.0
        width = max(1, round(logical_width * output_scale))
        height = max(1, round(logical_height * output_scale))
        props = _render_props(
            video,
            storyboard,
            article,
            width=logical_width,
            height=logical_height,
        )
        if not props["scenes"]:
            raise ValueError("Storyboard has no scenes to render")

        latest_version = (
            await session.scalar(
                select(func.coalesce(func.max(VideoRender.version), 0)).where(
                    VideoRender.video_id == video.id
                )
            )
            or 0
        ) + 1
        render_row = VideoRender(
            video_id=video.id,
            version=int(latest_version),
            render_type=render_type,
            status="rendering",
            width=width,
            height=height,
        )
        session.add(render_row)
        await session.flush()
        video.current_render_id = render_row.id
        video.published_render_id = None
        await set_video_status(
            session,
            video,
            "RENDERING",
            event_type="video.render_started",
            message=f"Rendering {render_type} v{render_row.version} ({width}x{height})",
            details={
                "render_id": str(render_row.id),
                "render_type": render_type,
                "width": width,
                "height": height,
                "actor": actor,
            },
        )
        await session.commit()
        video_id = video.id
        render_id = render_row.id
        version = render_row.version

    render_dir = video_dir / "renders"
    render_dir.mkdir(parents=True, exist_ok=True)
    stem = f"render-v{version}-{render_type}"
    silent_video = render_dir / f"{stem}-silent.mp4"
    output_video = render_dir / f"{stem}.mp4"
    storage_key = f"/media/videos/{video_id}/renders/{output_video.name}"
    renderer_output = f"/media/videos/{video_id}/renders/{silent_video.name}"
    job = {
        "compositionId": "NewsShort" if props.get("format") == "SHORT" else "NewsExplainer",
        "inputProps": props,
        "outputPath": renderer_output,
        "scale": output_scale,
    }

    try:
        renderer_url = settings.video_renderer_url.rstrip("/")
        timeout = httpx.Timeout(float(settings.video_render_timeout_seconds), connect=10.0)
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(f"{renderer_url}/render", json=job)
        if response.status_code >= 400:
            raise RuntimeError(
                f"Video renderer returned HTTP {response.status_code}: {response.text[:800]}"
            )
        if not silent_video.is_file() or silent_video.stat().st_size == 0:
            raise RuntimeError("Video renderer did not produce a video file")
        await _mux_narration(silent_video, complete_audio, output_video)
        try:
            silent_video.unlink(missing_ok=True)
        except Exception:
            pass
        duration_hint = float(
            (storyboard.storyboard_data or {}).get("total_duration_seconds")
            or props.get("total_duration_seconds")
            or 0
        )
        qa = await run_technical_qa(
            output_video,
            expected_width=width,
            expected_height=height,
            expected_duration_seconds=duration_hint or None,
            require_audio=True,
        )
        if not qa["ok"]:
            raise RuntimeError("Video QA failed: " + "; ".join(qa["errors"]))
        checksum = hashlib.sha256(output_video.read_bytes()).hexdigest()
        duration = float((qa.get("metadata") or {}).get("duration_seconds") or 0)

        async with AsyncSessionLocal() as session:
            row = await session.get(VideoRender, render_id)
            video = await session.get(Video, video_id)
            if row is None or video is None:
                raise ValueError("Render or video disappeared")
            row.status = "completed"
            row.storage_key = storage_key
            row.checksum = checksum
            row.width = width
            row.height = height
            row.duration_seconds = round(duration, 3)
            row.file_size_bytes = output_video.stat().st_size
            row.completed_at = utcnow()
            video.current_render_id = row.id
            if render_type == "final":
                await set_video_status(
                    session,
                    video,
                    "PENDING_APPROVAL",
                    event_type="video.render_completed",
                    message=f"Final render v{version} ready for human approval",
                    details={
                        "render_id": str(row.id),
                        "render_type": render_type,
                        "duration_seconds": round(duration, 3),
                        "checksum": checksum,
                        "qa": qa["checks"],
                        "actor": actor,
                    },
                )
            else:
                await set_video_status(
                    session,
                    video,
                    "QA",
                    event_type="video.preview_completed",
                    message=f"Preview render v{version} completed",
                    details={
                        "render_id": str(row.id),
                        "render_type": render_type,
                        "duration_seconds": round(duration, 3),
                        "checksum": checksum,
                        "qa": qa["checks"],
                        "actor": actor,
                    },
                )
            await session.commit()
            return await get_video_detail(session, video.id) or {}
    except Exception as exc:
        try:
            async with AsyncSessionLocal() as session:
                row = await session.get(VideoRender, render_id)
                video = await session.get(Video, video_id)
                if row is not None:
                    row.status = "failed"
                    row.error_message = str(exc)[:4000]
                    row.completed_at = utcnow()
                if video is not None:
                    await set_video_status(
                        session,
                        video,
                        "FAILED",
                        event_type="video.render_failed",
                        message=f"Video render failed: {str(exc)[:300]}",
                        details={
                            "render_id": str(render_id),
                            "render_type": render_type,
                            "error": str(exc)[:2000],
                        },
                        severity="error",
                    )
                await session.commit()
        except Exception:
            pass
        raise
