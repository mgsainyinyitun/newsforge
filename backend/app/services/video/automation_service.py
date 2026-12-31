import re
from pathlib import Path
from uuid import UUID

from sqlalchemy import exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Article, Video, VideoRender, VideoStoryboard
from app.services.settings_service import get_effective_settings
from app.services.video.video_service import (
    create_video_projects,
    log_video_event,
    utcnow,
)

FORMAT_PREFERENCES = {"auto", "SHORT", "LONG"}


def _content_text(content) -> str:
    if isinstance(content, dict):
        parts: list[str] = []
        sections = content.get("sections")
        if isinstance(sections, list):
            for section in sections:
                if not isinstance(section, dict):
                    continue
                if section.get("heading"):
                    parts.append(str(section["heading"]))
                for paragraph in section.get("paragraphs") or []:
                    if paragraph:
                        parts.append(str(paragraph))
        return "\n\n".join(parts)
    return str(content or "")


def content_stats(content) -> dict:
    sections = content.get("sections") if isinstance(content, dict) else []
    section_count = len(sections) if isinstance(sections, list) else 0
    paragraphs: list[str] = []
    if isinstance(sections, list):
        for section in sections:
            if isinstance(section, dict):
                paragraphs.extend(
                    str(paragraph)
                    for paragraph in (section.get("paragraphs") or [])
                    if paragraph
                )
    if not paragraphs:
        paragraphs = [part for part in _content_text(content).split("\n\n") if part.strip()]
    words = len(re.findall(r"\b[\w'-]+\b", _content_text(content)))
    return {
        "word_count": words,
        "section_count": section_count,
        "paragraph_count": len(paragraphs),
    }


def decide_video_format(article: Article, preference: str = "auto") -> dict:
    stats = content_stats(article.content or {})
    pref = (preference or "auto").strip()
    if pref.upper() in {"SHORT", "LONG"}:
        return {
            "format": pref.upper(),
            "reason": f"forced by setting video_auto_format={pref.upper()}",
            **stats,
        }
    word_count = stats["word_count"]
    sections = stats["section_count"]
    paragraphs = stats["paragraph_count"]
    long_signal = word_count >= 1500 and (sections >= 7 or paragraphs >= 24)
    very_long_signal = word_count >= 1800
    if long_signal or very_long_signal:
        return {
            "format": "LONG",
            "reason": (
                "deep article: "
                f"{word_count} words, {sections} sections, {paragraphs} paragraphs"
            ),
            **stats,
        }
    return {
        "format": "SHORT",
        "reason": (
            "focused update: "
            f"{word_count} words, {sections} sections, {paragraphs} paragraphs"
        ),
        **stats,
    }


async def prepare_scheduled_video_batch(
    session: AsyncSession,
    *,
    max_per_run: int | None = None,
    max_per_day: int | None = None,
    format_preference: str | None = None,
    actor: str = "video-automation",
) -> dict:
    effective = await get_effective_settings(session)
    per_run = int(
        max_per_run
        if max_per_run is not None
        else effective.get("video_auto_max_per_run", 1)
    )
    per_day = int(
        max_per_day
        if max_per_day is not None
        else effective.get("video_auto_max_per_day", 3)
    )
    preference = format_preference or str(
        effective.get("video_auto_format", "auto")
    )
    if preference not in FORMAT_PREFERENCES:
        preference = "auto"
    per_run = max(1, min(10, per_run))
    per_day = max(1, min(50, per_day))

    now = utcnow()
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    created_today = int(
        await session.scalar(
            select(func.count(Video.id)).where(Video.created_at >= day_start)
        )
        or 0
    )
    daily_remaining = max(0, per_day - created_today)
    slots = min(per_run, daily_remaining)
    base_details = {
        "created_today": created_today,
        "max_per_day": per_day,
        "max_per_run": per_run,
        "format_preference": preference,
        "slots": slots,
    }
    if slots <= 0:
        return {
            "reason": "daily_limit_reached",
            "selected": [],
            "created_today": created_today,
            "max_per_day": per_day,
            **base_details,
        }

    has_video = exists(select(Video.id).where(Video.article_id == Article.id))
    candidates = list(
        (
            await session.execute(
                select(Article)
                .where(Article.status == "published")
                .where(~has_video)
                .order_by(
                    Article.published_at.desc().nullslast(),
                    Article.created_at.desc(),
                )
                .limit(max(slots * 5, 20))
            )
        )
        .scalars()
        .all()
    )
    if not candidates:
        return {
            "reason": "no_eligible_articles",
            "selected": [],
            **base_details,
        }

    selected: list[dict] = []
    for article in candidates[:slots]:
        decision = decide_video_format(article, preference)
        videos = await create_video_projects(
            session,
            article_id=article.id,
            formats=[decision["format"]],
            actor=actor,
        )
        if not videos:
            continue
        video = videos[0]
        details = {
            "video_id": str(video.id),
            "article_id": str(article.id),
            "article_title": article.title,
            "format": decision["format"],
            "format_reason": decision["reason"],
            "word_count": decision["word_count"],
            "section_count": decision["section_count"],
            "paragraph_count": decision["paragraph_count"],
            "actor": actor,
        }
        log_video_event(
            session,
            video_id=video.id,
            event_type="video.auto_selected",
            message=(
                f"{actor} selected article '{article.title}' for a "
                f"{decision['format']} video: {decision['reason']}"
            ),
            details=details,
        )
        selected.append(details)

    await session.flush()
    if not selected:
        return {
            "reason": "no_eligible_articles",
            "selected": [],
            **base_details,
        }
    return {
        "reason": "queued",
        "selected": selected,
        **base_details,
    }


async def _load_video(video_id: UUID) -> Video | None:
    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        return await session.get(Video, video_id)


async def _has_audio(video: Video) -> bool:
    from app.db.session import AsyncSessionLocal

    if not video.current_storyboard_id:
        return False
    async with AsyncSessionLocal() as session:
        storyboard = await session.get(VideoStoryboard, video.current_storyboard_id)
        if storyboard is None:
            return False
        audio = (storyboard.storyboard_data or {}).get("audio") or {}
        complete_file = audio.get("complete_file")
        if not complete_file:
            return False
        path = (
            Path(settings.media_root)
            / "videos"
            / str(video.id)
            / "narration"
            / str(complete_file)
        )
        return path.is_file()


async def _has_edit_plan(video: Video) -> bool:
    from app.db.session import AsyncSessionLocal

    if not video.current_storyboard_id:
        return False
    async with AsyncSessionLocal() as session:
        storyboard = await session.get(VideoStoryboard, video.current_storyboard_id)
        if storyboard is None:
            return False
        data = storyboard.storyboard_data or {}
        plan = data.get("edit_plan") or {}
        return bool(plan.get("scenes"))


async def _has_completed_final_render(video: Video) -> bool:
    from app.db.session import AsyncSessionLocal

    if not video.current_render_id:
        return False
    async with AsyncSessionLocal() as session:
        render = await session.get(VideoRender, video.current_render_id)
        return bool(
            render
            and render.render_type == "final"
            and render.status == "completed"
        )


async def run_video_pipeline(
    video_id: UUID,
    *,
    actor: str = "video-automation",
) -> dict:
    from app.db.session import AsyncSessionLocal
    from app.services.video import (
        narration_service,
        publication_service,
        render_service,
        script_service,
        storyboard_service,
    )
    from app.services.video.video_service import get_video_detail

    video = await _load_video(video_id)
    if video is None:
        raise ValueError("Video not found")
    if video.status == "PUBLISHED":
        return {"video_id": str(video_id), "status": "PUBLISHED", "skipped": True}

    if not video.current_script_id:
        await script_service.generate_script(video_id, actor=actor)
    video = await _load_video(video_id)
    if video is None:
        raise ValueError("Video disappeared during automation")
    if not video.current_storyboard_id:
        await storyboard_service.generate_storyboard(video_id, actor=actor)
    video = await _load_video(video_id)
    if video is None:
        raise ValueError("Video disappeared during automation")
    if not await _has_audio(video):
        await narration_service.generate_narration(video_id, actor=actor)
    video = await _load_video(video_id)
    if video is None:
        raise ValueError("Video disappeared during automation")
    if not await _has_edit_plan(video):
        from app.services.video import direction_service

        await direction_service.generate_edit_plan(video_id, actor=actor)
    video = await _load_video(video_id)
    if video is None:
        raise ValueError("Video disappeared during automation")

    needs_render = not await _has_completed_final_render(video) or video.status not in {
        "PENDING_APPROVAL",
        "APPROVED",
        "PUBLISHED",
    }
    if needs_render:
        await render_service.render_video(
            video_id,
            render_type="final",
            actor=actor,
        )

    async with AsyncSessionLocal() as session:
        runtime = await get_effective_settings(session)
        auto_publish = bool(runtime.get("video_auto_publish", True))
        if auto_publish:
            result = await publication_service.auto_approve_and_publish_video(
                session,
                video_id=video_id,
                actor=actor,
            )
            await session.commit()
            return {
                "video_id": str(video_id),
                "status": result.get("status"),
                "auto_published": bool(result.get("auto_published")),
            }
        video = await session.get(Video, video_id)
        return {
            "video_id": str(video_id),
            "status": video.status if video is not None else "UNKNOWN",
            "auto_published": False,
        }
