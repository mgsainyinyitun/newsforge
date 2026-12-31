import json
from typing import Any
from uuid import UUID

from app.agents.video import build_video_editor_agent
from app.models import Video, VideoScript, VideoStoryboard
from app.schemas.video.edit import (
    CharacterLook,
    CharacterPlan,
    PropPlan,
    SceneEditPlan,
    ShotPlan,
    TimedCharacterAction,
    VideoEditPlan,
)
from app.services import agent_service
from app.services.video.video_service import (
    get_video_detail,
    iso,
    log_video_event,
    utcnow,
)


def _default_action(role: str, index: int) -> str:
    if role in {"presenter", "reporter"}:
        return "reporting" if index == 0 else "presenting"
    if role in {"engineer", "developer"}:
        return "typing" if index == 0 else "pointing"
    if role in {"analyst", "trader", "executive"}:
        return "explaining" if index == 0 else "pointing"
    return "talking"


def _default_scene_plan(scene: dict) -> SceneEditPlan:
    duration = max(1.0, float(scene.get("duration_seconds") or 10))
    roles = list(scene.get("characters") or ["presenter"])[:3]
    if not roles:
        roles = ["presenter"]
    raw_actions = list(scene.get("character_actions") or [])
    characters: list[CharacterPlan] = []
    count = len(roles)
    for index, role in enumerate(roles):
        x = 50 if count == 1 else 28 + index * (44 / max(1, count - 1))
        action = raw_actions[index] if index < len(raw_actions) else _default_action(str(role), index)
        characters.append(
            CharacterPlan(
                role=role,
                x_percent=x,
                bottom_percent=8,
                scale=1.0,
                entrance="slide_left" if index % 2 == 0 else "slide_right",
                entrance_seconds=0.45,
                emotion=scene.get("mood") or "neutral",
                talking=True,
                actions=[
                    TimedCharacterAction(
                        action=action,
                        start_seconds=0,
                        end_seconds=duration,
                    )
                ],
            )
        )
    props: list[PropPlan] = []
    raw_props = list(scene.get("props") or [])[:6]
    for index, prop in enumerate(raw_props):
        props.append(
            PropPlan(
                prop=prop,
                x_percent=[12, 88, 14, 86, 50, 78][index % 6],
                y_percent=[20, 24, 52, 50, 8, 68][index % 6],
                scale=1.0,
                enter_seconds=0.2 + index * 0.12,
                motion="float" if index % 2 else "pop",
            )
        )
    return SceneEditPlan(
        scene_number=int(scene.get("scene_number") or 1),
        scene_theme=scene.get("visual_instructions") or scene.get("mood") or "Story beat",
        shots=[
            ShotPlan(
                shot_number=1,
                start_seconds=0,
                end_seconds=duration,
                setting=scene.get("setting") or "generic",
                camera_move=scene.get("camera_move") or "push_in",
                fx=list(scene.get("fx") or []),
                characters=characters,
                props=props,
                transition_in="cut",
                action_summary=scene.get("visual_instructions") or "Characters animate the story beat.",
            )
        ],
    )


def _sanitize_scene(edit: SceneEditPlan, scene: dict) -> dict:
    duration = max(1.0, float(scene.get("duration_seconds") or 10))
    shots = sorted(edit.shots, key=lambda item: item.start_seconds)
    if not shots:
        return _default_scene_plan(scene).model_dump(mode="json")
    raw_weights = [max(0.6, shot.end_seconds - shot.start_seconds) for shot in shots]
    total_weight = sum(raw_weights) or len(shots)
    cursor = 0.0
    clean_shots: list[dict] = []
    for index, (shot, weight) in enumerate(zip(shots, raw_weights)):
        raw_duration = max(0.6, shot.end_seconds - shot.start_seconds)
        if index == len(shots) - 1:
            shot_duration = max(0.5, duration - cursor)
        else:
            shot_duration = duration * weight / total_weight
        start = cursor
        end = min(duration, start + shot_duration)
        cursor = end
        scale = shot_duration / raw_duration

        characters: list[dict] = []
        for char_index, character in enumerate(shot.characters[:3]):
            actions = sorted(character.actions, key=lambda item: item.start_seconds)
            clean_actions: list[TimedCharacterAction] = []
            for action in actions[:4]:
                a_start = max(0.0, min(shot_duration, action.start_seconds * scale))
                if action.end_seconds is None:
                    a_end = shot_duration
                else:
                    a_end = max(0.0, min(shot_duration, action.end_seconds * scale))
                if a_end - a_start < 0.25:
                    a_end = min(shot_duration, a_start + 0.6)
                if a_end <= a_start:
                    a_start = max(0.0, a_end - 0.6)
                clean_actions.append(
                    TimedCharacterAction(
                        action=action.action,
                        start_seconds=round(a_start, 3),
                        end_seconds=round(a_end, 3),
                        intensity=action.intensity,
                    )
                )
            if not clean_actions:
                clean_actions = [
                    TimedCharacterAction(
                        action=_default_action(str(character.role), char_index),
                        start_seconds=0,
                        end_seconds=round(shot_duration, 3),
                    )
                ]
            characters.append(
                {
                    "role": character.role,
                    "look": character.look.model_dump(mode="json") if character.look else None,
                    "x_percent": round(character.x_percent, 2),
                    "bottom_percent": round(character.bottom_percent, 2),
                    "scale": round(character.scale, 3),
                    "entrance": character.entrance,
                    "entrance_seconds": round(min(character.entrance_seconds, max(0.1, shot_duration / 2)), 3),
                    "emotion": character.emotion,
                    "talking": character.talking,
                    "gaze": character.gaze,
                    "actions": [action.model_dump(mode="json") for action in clean_actions],
                }
            )

        props: list[dict] = []
        for prop in shot.props[:6]:
            enter = max(0.0, min(shot_duration, prop.enter_seconds * scale))
            exit_at = None
            if prop.exit_seconds is not None:
                exit_at = max(enter + 0.2, min(shot_duration, prop.exit_seconds * scale))
            props.append(
                {
                    "prop": prop.prop,
                    "x_percent": round(prop.x_percent, 2),
                    "y_percent": round(prop.y_percent, 2),
                    "scale": round(prop.scale, 3),
                    "enter_seconds": round(enter, 3),
                    "exit_seconds": round(exit_at, 3) if exit_at is not None else None,
                    "motion": prop.motion,
                    "speed": round(prop.speed, 3),
                }
            )

        clean_shots.append(
            {
                "shot_number": index + 1,
                "start_seconds": round(start, 3),
                "end_seconds": round(max(start + 0.5, end), 3),
                "setting": shot.setting,
                "camera_move": shot.camera_move,
                "fx": [item for item in shot.fx if item != "none"][:3],
                "characters": characters,
                "props": props,
                "transition_in": "cut" if index == 0 else shot.transition_in,
                "action_summary": shot.action_summary,
            }
        )
    return {
        "scene_number": int(scene.get("scene_number") or edit.scene_number),
        "scene_theme": edit.scene_theme,
        "shots": clean_shots,
    }


async def generate_edit_plan(video_id: UUID, actor: str | None = None) -> dict:
    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        video = await session.get(Video, video_id)
        if video is None:
            raise ValueError("Video not found")
        if video.status == "PUBLISHED":
            raise ValueError("Published videos cannot regenerate the animation plan")
        script = (
            await session.get(VideoScript, video.current_script_id)
            if video.current_script_id
            else None
        )
        storyboard = (
            await session.get(VideoStoryboard, video.current_storyboard_id)
            if video.current_storyboard_id
            else None
        )
        if script is None:
            raise ValueError("Generate a script before creating an animation plan")
        if storyboard is None:
            raise ValueError("Generate a storyboard before creating an animation plan")
        data = dict(storyboard.storyboard_data or {})
        scenes = list(data.get("scenes") or [])
        if not scenes:
            raise ValueError("Storyboard has no scenes")
        payload = {
            "video": {
                "title": video.title,
                "format": video.format,
                "width": video.width,
                "height": video.height,
                "fps": video.fps,
                "target_duration_seconds": video.target_duration_seconds,
            },
            "script": {
                "title": script.title,
                "hook": script.hook,
                "segments": script.segments or [],
                "closing_text": script.closing_text,
            },
            "storyboard_scenes": [
                {
                    "scene_number": scene.get("scene_number"),
                    "duration_seconds": scene.get("duration_seconds"),
                    "narration": scene.get("narration"),
                    "visual_instructions": scene.get("visual_instructions"),
                    "illustration_key": scene.get("illustration_key"),
                    "characters": scene.get("characters") or [],
                    "props": scene.get("props") or [],
                    "setting": scene.get("setting"),
                    "mood": scene.get("mood"),
                }
                for scene in scenes
            ],
        }
        input_text = (
            "Read the script and storyboard carefully. Direct a complete character-driven "
            "animation plan for the video. The result is a shot-by-shot VideoEditPlan "
            "covering every storyboard scene exactly once. No text, captions, titles or "
            "labels appear in the final video. Define precise shot timings relative to each "
            "scene, character staging and looks, timed actions relative to each shot, prop "
            "placement and motion, camera moves, effects and shot transitions. Make every "
            "scene feel purposefully directed for its specific story instead of generic.\n\n"
            + json.dumps(payload, ensure_ascii=False, indent=2, default=str)
        )
        log_video_event(
            session,
            video_id=video.id,
            event_type="video.edit_plan_requested",
            message=f"Directing animation plan for '{video.title}'",
            details={"video_id": str(video.id), "actor": actor},
        )
        await session.commit()

        result = await agent_service.execute_agent(
            agent_name="video_editor",
            role="Video Editor / Animation Director",
            task_type="video_edit",
            story_id=None,
            input_data={
                "video_id": str(video.id),
                "script_id": str(script.id),
                "storyboard_id": str(storyboard.id),
            },
            input_text=input_text,
            output_type=VideoEditPlan,
            agent_factory=build_video_editor_agent,
            max_turns=4,
        )

    async with AsyncSessionLocal() as session:
        video = await session.get(Video, video_id)
        if video is None:
            raise ValueError("Video not found")
        storyboard = (
            await session.get(VideoStoryboard, video.current_storyboard_id)
            if video.current_storyboard_id
            else None
        )
        if storyboard is None:
            raise ValueError("Storyboard disappeared while directing")
        data = dict(storyboard.storyboard_data or {})
        scenes = list(data.get("scenes") or [])
        plan: VideoEditPlan = result.output
        plans_by_scene = {edit.scene_number: edit for edit in plan.scenes}
        clean_scenes: list[dict] = []
        missing_scenes: list[int] = []
        for scene in sorted(scenes, key=lambda item: int(item.get("scene_number") or 0)):
            scene_number = int(scene.get("scene_number") or 0)
            edit = plans_by_scene.get(scene_number)
            if edit is None:
                missing_scenes.append(scene_number)
                edit = _default_scene_plan(scene)
            clean_scenes.append(_sanitize_scene(edit, scene))
        shot_count = sum(len(item.get("shots") or []) for item in clean_scenes)
        data["edit_plan"] = {
            "title": plan.title,
            "creative_direction": plan.creative_direction,
            "scenes": clean_scenes,
        }
        data["edit_plan_meta"] = {
            "generated_at": iso(utcnow()),
            "model": result.model_name,
            "agent_run_id": str(result.run_id),
            "scene_count": len(clean_scenes),
            "shot_count": shot_count,
            "missing_scenes": missing_scenes,
            "actor": actor,
        }
        storyboard.storyboard_data = data
        video.current_render_id = None
        video.published_render_id = None
        await session.flush()
        log_video_event(
            session,
            video_id=video.id,
            event_type="video.edit_plan_ready",
            message=(
                f"Animation plan generated: {len(clean_scenes)} scenes, "
                f"{shot_count} shots"
            ),
            details={
                "scene_count": len(clean_scenes),
                "shot_count": shot_count,
                "missing_scenes": missing_scenes,
                "agent_run_id": str(result.run_id),
                "actor": actor,
            },
        )
        await session.commit()
    async with AsyncSessionLocal() as fresh:
        return await get_video_detail(fresh, video_id) or {}
