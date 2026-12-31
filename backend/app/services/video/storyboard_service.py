import json
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.video import build_storyboard_director_agent
from app.models import Video, VideoScript, VideoStoryboard
from app.schemas.video.storyboard import Storyboard
from app.services import agent_service
from app.services.video.tts.ssml_builder import sanitize_delivery
from app.services.video.video_service import get_video_detail, set_video_status


async def generate_storyboard(video_id: UUID, actor: str | None = None) -> dict:
    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        video = await session.get(Video, video_id)
        if video is None:
            raise ValueError("Video not found")
        script = (
            await session.get(VideoScript, video.current_script_id)
            if video.current_script_id
            else None
        )
        if script is None:
            raise ValueError("Generate a video script before creating a storyboard")
        script_payload = {
            "id": str(script.id),
            "version": script.version,
            "title": script.title,
            "format": video.format,
            "hook": script.hook,
            "segments": script.segments or [],
            "closing_text": script.closing_text,
            "target_duration_seconds": script.target_duration_seconds,
            "source_urls": script.source_urls or [],
        }
        allowed_claim_ids = {
            str(claim_id)
            for segment in (script.segments or [])
            if isinstance(segment, dict)
            for claim_id in (segment.get("source_claim_ids") or [])
        }
        input_text = (
            "Convert this approved video script into a timed animated storyboard. "
            "Return only the Storyboard structured output. Match the exact format, "
            "width, height and fps. Preserve the narration and scene order exactly. "
            "Copy each matching script segment's delivery direction (tone, pace and "
            "pause_cues) into its storyboard scene; do not invent or rewrite pause cues. "
            "Use only claim IDs that appear in the script segments; never invent IDs.\n\n"
            + json.dumps(script_payload, ensure_ascii=False, indent=2, default=str)
        )
        await set_video_status(
            session,
            video,
            "STORYBOARDING",
            event_type="video.storyboard_requested",
            message=f"Generating {video.format} storyboard for '{video.title}'",
            details={"video_id": str(video.id), "script_id": str(script.id), "actor": actor},
        )
        await session.commit()

        result = await agent_service.execute_agent(
            agent_name="storyboard_director",
            role="Storyboard Director",
            task_type="video_storyboard",
            story_id=None,
            input_data={
                "video_id": str(video.id),
                "script_id": str(script.id),
                "format": video.format,
            },
            input_text=input_text,
            output_type=Storyboard,
            agent_factory=build_storyboard_director_agent,
            max_turns=4,
        )

    async with AsyncSessionLocal() as session:
        video = await session.get(Video, video_id)
        if video is None:
            raise ValueError("Video not found")
        storyboard: Storyboard = result.output
        if storyboard.format != video.format:
            raise ValueError(
                f"Storyboard format mismatch: expected {video.format}, got {storyboard.format}"
            )
        if (storyboard.width, storyboard.height) != (video.width, video.height):
            raise ValueError(
                "Storyboard dimensions mismatch: expected "
                f"{video.width}x{video.height}, got {storyboard.width}x{storyboard.height}"
            )
        if storyboard.fps != video.fps:
            raise ValueError(
                f"Storyboard fps mismatch: expected {video.fps}, got {storyboard.fps}"
            )
        total_duration = sum(scene.duration_seconds for scene in storyboard.scenes)
        if total_duration < 10 or total_duration > 600:
            raise ValueError(
                f"Storyboard total duration {total_duration}s is outside the safe range"
            )

        script_segments = [
            segment for segment in (script.segments or []) if isinstance(segment, dict)
        ]
        unknown_ids: list[str] = []
        dropped_pause_cues: list[str] = []
        scenes_payload: list[dict[str, Any]] = []
        for scene_index, scene in enumerate(storyboard.scenes):
            filtered_ids: list[str] = []
            for claim_id in scene.source_claim_ids:
                if claim_id in allowed_claim_ids:
                    filtered_ids.append(claim_id)
                else:
                    unknown_ids.append(claim_id)
            delivery_source = scene.delivery
            if delivery_source is None and scene_index < len(script_segments):
                delivery_source = script_segments[scene_index].get("delivery")
            delivery, dropped = sanitize_delivery(delivery_source, scene.narration)
            dropped_pause_cues.extend(dropped)
            scenes_payload.append(
                {
                    **scene.model_dump(mode="json"),
                    "delivery": delivery.model_dump(mode="json") if delivery else None,
                    "source_claim_ids": filtered_ids,
                }
            )
        data_payload = {
            "format": storyboard.format,
            "width": storyboard.width,
            "height": storyboard.height,
            "fps": storyboard.fps,
            "scenes": scenes_payload,
            "total_duration_seconds": total_duration,
            "script_id": str(script.id),
            "script_version": script.version,
        }
        latest_version = (
            await session.scalar(
                select(func.coalesce(func.max(VideoStoryboard.version), 0)).where(
                    VideoStoryboard.video_id == video.id
                )
            )
            or 0
        ) + 1
        row = VideoStoryboard(
            video_id=video.id,
            version=int(latest_version),
            storyboard_data=data_payload,
        )
        session.add(row)
        await session.flush()
        video.current_storyboard_id = row.id
        video.current_render_id = None
        video.published_render_id = None
        await set_video_status(
            session,
            video,
            "STORYBOARD_READY",
            event_type="video.storyboard_ready",
            message=f"Video storyboard v{row.version} generated with {len(scenes_payload)} scenes",
            details={
                "storyboard_id": str(row.id),
                "version": row.version,
                "scene_count": len(scenes_payload),
                "total_duration_seconds": total_duration,
                "unknown_claim_ids": unknown_ids[:25],
                "dropped_pause_cues": dropped_pause_cues[:25],
                "agent_run_id": str(result.run_id),
                "actor": actor,
            },
        )
        await session.commit()
        return await get_video_detail(session, video.id) or {}
