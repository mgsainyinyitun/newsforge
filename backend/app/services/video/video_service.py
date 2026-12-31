import re
from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Article,
    SystemEvent,
    Video,
    VideoApproval,
    VideoAsset,
    VideoRender,
    VideoScript,
    VideoStoryboard,
)

FORMAT_CONFIG = {
    "SHORT": {
        "width": 1080,
        "height": 1920,
        "target_duration_seconds": 45,
        "preview_width": 540,
        "preview_height": 960,
        "label": "Short",
    },
    "LONG": {
        "width": 1920,
        "height": 1080,
        "target_duration_seconds": 240,
        "preview_width": 960,
        "preview_height": 540,
        "label": "Long-form",
    },
}

PUBLISHABLE_VIDEO_STATES = {"APPROVED"}
EDITABLE_SCRIPT_STATES = {
    "PLANNED",
    "SCRIPT_READY",
    "STORYBOARD_READY",
    "NARRATION",
    "NEEDS_REVISION",
    "FAILED",
    "ON_HOLD",
}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def slugify(value: str, fallback: str = "video") -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (value or "").lower()).strip("-")
    slug = re.sub(r"-{2,}", "-", slug)
    return slug[:120].strip("-") or fallback


async def _unique_video_slug(session: AsyncSession, base: str) -> str:
    candidate = slugify(base)
    counter = 2
    while True:
        existing = await session.scalar(select(Video.id).where(Video.slug == candidate))
        if existing is None:
            return candidate
        candidate = f"{slugify(base)[:110]}-{counter}"
        counter += 1


def log_video_event(
    session: AsyncSession,
    *,
    video_id: UUID | None,
    event_type: str,
    message: str,
    details: dict | None = None,
    severity: str = "info",
) -> None:
    session.add(
        SystemEvent(
            event_type=event_type,
            severity=severity,
            source="video",
            message=message[:4000],
            details=details or {},
            entity_type="video",
            entity_id=str(video_id) if video_id else None,
        )
    )


async def create_video_projects(
    session: AsyncSession,
    *,
    article_id: UUID,
    formats: list[str],
    actor: str | None = None,
) -> list[Video]:
    article = await session.get(Article, article_id)
    if article is None:
        raise ValueError("Article not found")
    if article.status not in {"approved", "published"}:
        raise ValueError(
            "Video projects can only be created for approved or published articles "
            f"(current: {article.status})"
        )

    created: list[Video] = []
    for raw_format in formats:
        video_format = (raw_format or "").upper()
        if video_format not in FORMAT_CONFIG:
            raise ValueError(f"Unsupported video format: {raw_format}")
        existing = await session.scalar(
            select(Video)
            .where(Video.article_id == article.id, Video.format == video_format)
            .order_by(Video.created_at.desc())
            .limit(1)
        )
        if existing is not None:
            created.append(existing)
            continue
        cfg = FORMAT_CONFIG[video_format]
        video = Video(
            article_id=article.id,
            title=f"{article.title} — {cfg['label']}"[:300],
            slug=await _unique_video_slug(
                session, f"{article.slug or article.title}-{video_format.lower()}"
            ),
            format=video_format,
            status="PLANNED",
            width=cfg["width"],
            height=cfg["height"],
            fps=30,
            target_duration_seconds=cfg["target_duration_seconds"],
        )
        session.add(video)
        await session.flush()
        log_video_event(
            session,
            video_id=video.id,
            event_type="video.project_created",
            message=f"{actor or 'system'} created {video_format} video project for '{article.title}'",
            details={
                "article_id": str(article.id),
                "format": video_format,
                "actor": actor,
            },
        )
        created.append(video)
    await session.flush()
    return created


async def _current_script(
    session: AsyncSession, video: Video
) -> VideoScript | None:
    if not video.current_script_id:
        return None
    return await session.get(VideoScript, video.current_script_id)


async def _current_storyboard(
    session: AsyncSession, video: Video
) -> VideoStoryboard | None:
    if not video.current_storyboard_id:
        return None
    return await session.get(VideoStoryboard, video.current_storyboard_id)


def serialize_render(row: VideoRender) -> dict:
    return {
        "id": str(row.id),
        "version": row.version,
        "render_type": row.render_type,
        "status": row.status,
        "storage_key": row.storage_key,
        "url": row.storage_key,
        "checksum": row.checksum,
        "width": row.width,
        "height": row.height,
        "duration_seconds": row.duration_seconds,
        "file_size_bytes": row.file_size_bytes,
        "error_message": row.error_message,
        "created_at": iso(row.created_at),
        "completed_at": iso(row.completed_at),
    }


def serialize_script(row: VideoScript | None) -> dict | None:
    if row is None:
        return None
    return {
        "id": str(row.id),
        "version": row.version,
        "title": row.title,
        "language": row.language,
        "hook": row.hook,
        "segments": row.segments or [],
        "closing_text": row.closing_text,
        "source_urls": row.source_urls or [],
        "target_duration_seconds": row.target_duration_seconds,
        "model_name": row.model_name,
        "provider": row.provider,
        "created_at": iso(row.created_at),
    }


def serialize_storyboard(row: VideoStoryboard | None) -> dict | None:
    if row is None:
        return None
    data = row.storyboard_data or {}
    return {
        "id": str(row.id),
        "version": row.version,
        "storyboard_data": data,
        "format": data.get("format"),
        "width": data.get("width"),
        "height": data.get("height"),
        "fps": data.get("fps"),
        "scenes": data.get("scenes") or [],
        "audio": data.get("audio") or {},
        "edit_plan": data.get("edit_plan") or None,
        "edit_plan_meta": data.get("edit_plan_meta") or None,
        "created_at": iso(row.created_at),
    }


def serialize_video_summary(video: Video, article: Article | None = None) -> dict:
    return {
        "id": str(video.id),
        "article_id": str(video.article_id),
        "title": video.title,
        "slug": video.slug,
        "format": video.format,
        "status": video.status,
        "width": video.width,
        "height": video.height,
        "fps": video.fps,
        "target_duration_seconds": video.target_duration_seconds,
        "current_script_id": str(video.current_script_id)
        if video.current_script_id
        else None,
        "current_storyboard_id": str(video.current_storyboard_id)
        if video.current_storyboard_id
        else None,
        "current_render_id": str(video.current_render_id)
        if video.current_render_id
        else None,
        "published_at": iso(video.published_at),
        "created_at": iso(video.created_at),
        "updated_at": iso(video.updated_at),
        "article": (
            {
                "id": str(article.id),
                "title": article.title,
                "slug": article.slug,
                "status": article.status,
                "featured_image_url": article.featured_image_url,
            }
            if article is not None
            else None
        ),
    }


async def list_videos(
    session: AsyncSession,
    *,
    status_filter: str | None = None,
    article_id: UUID | None = None,
) -> list[dict]:
    stmt = (
        select(Video, Article)
        .outerjoin(Article, Article.id == Video.article_id)
        .order_by(Video.created_at.desc())
    )
    if status_filter and status_filter.lower() != "all":
        stmt = stmt.where(Video.status == status_filter.upper())
    if article_id is not None:
        stmt = stmt.where(Video.article_id == article_id)
    rows = (await session.execute(stmt)).all()
    return [serialize_video_summary(video, article) for video, article in rows]


async def get_video_detail(session: AsyncSession, video_id: UUID) -> dict | None:
    video = await session.get(Video, video_id)
    if video is None:
        return None
    article = await session.get(Article, video.article_id)
    script = await _current_script(session, video)
    storyboard = await _current_storyboard(session, video)
    renders = list(
        (
            await session.execute(
                select(VideoRender)
                .where(VideoRender.video_id == video.id)
                .order_by(VideoRender.version.desc())
            )
        )
        .scalars()
        .all()
    )
    assets = list(
        (
            await session.execute(
                select(VideoAsset)
                .where(VideoAsset.video_id == video.id)
                .order_by(VideoAsset.created_at.asc())
            )
        )
        .scalars()
        .all()
    )
    approvals = list(
        (
            await session.execute(
                select(VideoApproval)
                .where(VideoApproval.video_id == video.id)
                .order_by(VideoApproval.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    latest_render = renders[0] if renders else None
    current_render = next(
        (r for r in renders if r.id == video.current_render_id), latest_render
    )
    latest_approval = approvals[0] if approvals else None
    approved_current = bool(
        latest_approval
        and latest_approval.decision == "approved"
        and current_render is not None
        and current_render.render_type == "final"
        and latest_approval.render_id == current_render.id
    )
    data = serialize_video_summary(video, article)
    data.update(
        {
            "article": (
                {
                    "id": str(article.id),
                    "title": article.title,
                    "slug": article.slug,
                    "summary": article.summary,
                    "status": article.status,
                    "category": article.category,
                    "featured_image_url": article.featured_image_url,
                    "published_at": iso(article.published_at),
                }
                if article is not None
                else None
            ),
            "script": serialize_script(script),
            "storyboard": serialize_storyboard(storyboard),
            "renders": [serialize_render(r) for r in renders],
            "current_render": serialize_render(current_render) if current_render else None,
            "latest_render": serialize_render(latest_render) if latest_render else None,
            "assets": [
                {
                    "id": str(a.id),
                    "asset_type": a.asset_type,
                    "storage_key": a.storage_key,
                    "url": a.storage_key,
                    "source_url": a.source_url,
                    "provider": a.provider,
                    "license_type": a.license_type,
                    "license_url": a.license_url,
                    "attribution": a.attribution,
                    "checksum": a.checksum,
                    "created_at": iso(a.created_at),
                }
                for a in assets
            ],
            "approvals": [
                {
                    "id": str(a.id),
                    "render_id": str(a.render_id),
                    "reviewer_id": a.reviewer_id,
                    "decision": a.decision,
                    "comments": a.comments,
                    "created_at": iso(a.created_at),
                }
                for a in approvals
            ],
            "current_approval": (
                {
                    "id": str(latest_approval.id),
                    "render_id": str(latest_approval.render_id),
                    "reviewer_id": latest_approval.reviewer_id,
                    "decision": latest_approval.decision,
                    "comments": latest_approval.comments,
                    "created_at": iso(latest_approval.created_at),
                }
                if latest_approval
                else None
            ),
            "statuses": {
                "has_script": script is not None,
                "has_storyboard": storyboard is not None,
                "has_renders": bool(renders),
                "current_render_approved": approved_current,
                "can_publish": approved_current and video.status == "APPROVED",
            },
        }
    )
    return data


async def get_video_by_slug(session: AsyncSession, slug: str) -> dict | None:
    video = await session.scalar(
        select(Video).where(
            Video.slug == slug,
            Video.status == "PUBLISHED",
            Video.published_at.is_not(None),
        )
    )
    if video is None:
        return None
    return await get_video_detail(session, video.id)


async def list_published_videos(
    session: AsyncSession,
    *,
    format_filter: str | None = None,
    limit: int = 24,
    offset: int = 0,
) -> list[dict]:
    stmt = (
        select(Video)
        .where(Video.status == "PUBLISHED", Video.published_at.is_not(None))
        .order_by(Video.published_at.desc())
        .offset(offset)
        .limit(limit)
    )
    if format_filter:
        stmt = stmt.where(Video.format == format_filter.upper())
    videos = list((await session.execute(stmt)).scalars().all())
    results: list[dict] = []
    for video in videos:
        detail = await get_video_detail(session, video.id)
        if detail:
            results.append(detail)
    return results


async def set_video_status(
    session: AsyncSession,
    video: Video,
    status: str,
    *,
    event_type: str | None = None,
    message: str | None = None,
    details: dict | None = None,
    severity: str = "info",
) -> None:
    if status not in {
        "PLANNED",
        "SCRIPTING",
        "SCRIPT_READY",
        "STORYBOARDING",
        "STORYBOARD_READY",
        "ASSET_PREPARATION",
        "NARRATION",
        "RENDERING",
        "QA",
        "PENDING_APPROVAL",
        "APPROVED",
        "PUBLISHING",
        "PUBLISHED",
        "NEEDS_REVISION",
        "REJECTED",
        "FAILED",
        "ON_HOLD",
    }:
        raise ValueError(f"Invalid video status: {status}")
    video.status = status
    video.updated_at = utcnow()
    await session.flush()
    if event_type:
        log_video_event(
            session,
            video_id=video.id,
            event_type=event_type,
            message=message or f"Video status changed to {status}",
            details=details,
            severity=severity,
        )
