from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import AuditLog, Video, VideoApproval, VideoRender
from app.services.video.video_service import log_video_event, utcnow


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


async def _load_current_render(
    session: AsyncSession, video: Video
) -> VideoRender | None:
    if not video.current_render_id:
        return None
    return await session.get(VideoRender, video.current_render_id)


def _render_path(render: VideoRender) -> Path | None:
    if not render.storage_key or not render.storage_key.startswith("/media/"):
        return None
    return Path(settings.media_root) / render.storage_key.removeprefix("/media/")


async def record_video_approval(
    session: AsyncSession,
    *,
    video_id: UUID,
    decision: str,
    reviewer_id: str,
    comments: str | None = None,
    render_id: UUID | None = None,
) -> dict:
    if decision not in {"approved", "needs_revision", "rejected"}:
        raise ValueError("Unsupported video approval decision")
    video = await session.get(Video, video_id)
    if video is None:
        raise ValueError("Video not found")
    render = (
        await session.get(VideoRender, render_id)
        if render_id is not None
        else await _load_current_render(session, video)
    )
    if render is None or render.video_id != video.id:
        raise ValueError("Video render not found")
    if video.current_render_id != render.id:
        raise ValueError("Approval must reference the current render")

    if decision == "approved":
        if render.render_type != "final":
            raise ValueError("Only final renders can be approved and published")
        if render.status != "completed":
            raise ValueError("Render must be completed before approval")
        if video.status != "PENDING_APPROVAL":
            raise ValueError(
                f"Video can only be approved from PENDING_APPROVAL (current: {video.status})"
            )
        target_status = "APPROVED"
    elif decision == "needs_revision":
        if video.status not in {"PENDING_APPROVAL", "APPROVED", "NEEDS_REVISION"}:
            raise ValueError(f"Video cannot be returned for revision from {video.status}")
        target_status = "NEEDS_REVISION"
    else:
        if video.status not in {"PENDING_APPROVAL", "APPROVED", "NEEDS_REVISION", "ON_HOLD"}:
            raise ValueError(f"Video cannot be rejected from {video.status}")
        target_status = "REJECTED"

    approval = VideoApproval(
        video_id=video.id,
        render_id=render.id,
        reviewer_id=reviewer_id,
        decision=decision,
        comments=comments,
    )
    session.add(approval)
    await session.flush()
    video.status = target_status
    video.updated_at = utcnow()
    session.add(
        AuditLog(
            actor_type="human",
            actor_id=reviewer_id,
            action=f"video.{decision}",
            entity_type="video",
            entity_id=str(video.id),
            details={
                "render_id": str(render.id),
                "render_version": render.version,
                "comments": comments,
            },
        )
    )
    log_video_event(
        session,
        video_id=video.id,
        event_type=f"video.{decision}",
        message=f"{reviewer_id} marked video {decision} (render v{render.version})",
        details={
            "render_id": str(render.id),
            "render_version": render.version,
            "comments": comments,
            "reviewer_id": reviewer_id,
        },
        severity="warning" if decision in {"needs_revision", "rejected"} else "info",
    )
    await session.flush()
    return {
        "approval_id": str(approval.id),
        "video_id": str(video.id),
        "render_id": str(render.id),
        "decision": decision,
        "video_status": video.status,
        "created_at": _iso(approval.created_at),
    }


async def auto_approve_and_publish_video(
    session: AsyncSession,
    *,
    video_id: UUID,
    actor: str = "video-automation",
    comments: str | None = None,
) -> dict:
    video = await session.get(Video, video_id)
    if video is None:
        raise ValueError("Video not found")
    if video.status == "PUBLISHED":
        return {
            "video_id": str(video.id),
            "render_id": str(video.published_render_id)
            if video.published_render_id
            else None,
            "status": "PUBLISHED",
            "published_at": _iso(video.published_at),
            "auto_published": False,
            "already_published": True,
        }
    if video.status == "PENDING_APPROVAL":
        render = await _load_current_render(session, video)
        if render is None or render.render_type != "final" or render.status != "completed":
            raise ValueError("Current final render is not available")
        approval = VideoApproval(
            video_id=video.id,
            render_id=render.id,
            reviewer_id=actor,
            decision="approved",
            comments=comments
            or "Auto-approved by scheduled video automation",
        )
        session.add(approval)
        await session.flush()
        video.status = "APPROVED"
        video.updated_at = utcnow()
        session.add(
            AuditLog(
                actor_type="system",
                actor_id=actor,
                action="video.auto_approved",
                entity_type="video",
                entity_id=str(video.id),
                details={
                    "render_id": str(render.id),
                    "render_version": render.version,
                    "approval_id": str(approval.id),
                },
            )
        )
        log_video_event(
            session,
            video_id=video.id,
            event_type="video.auto_approved",
            message=(
                f"{actor} auto-approved video (render v{render.version})"
            ),
            details={
                "render_id": str(render.id),
                "render_version": render.version,
                "approval_id": str(approval.id),
                "actor": actor,
            },
        )
        await session.flush()
    if video.status != "APPROVED":
        raise ValueError(
            f"Video cannot be auto-published from status {video.status}"
        )
    result = await publish_video(
        session,
        video_id=video_id,
        reviewer_id=actor,
        actor_type="system",
    )
    result["auto_published"] = True
    return result


async def publish_video(
    session: AsyncSession,
    *,
    video_id: UUID,
    reviewer_id: str,
    actor_type: str = "human",
) -> dict:
    video = await session.get(Video, video_id)
    if video is None:
        raise ValueError("Video not found")
    if video.status != "APPROVED":
        raise ValueError(
            f"Video must be APPROVED before publishing (current: {video.status})"
        )
    render = await _load_current_render(session, video)
    if render is None or render.render_type != "final" or render.status != "completed":
        raise ValueError("Current final render is not available")
    approval = await session.scalar(
        select(VideoApproval)
        .where(
            VideoApproval.video_id == video.id,
            VideoApproval.render_id == render.id,
            VideoApproval.decision == "approved",
        )
        .order_by(VideoApproval.created_at.desc())
        .limit(1)
    )
    if approval is None:
        raise ValueError("This exact render has not been approved")
    path = _render_path(render)
    if path is None or not path.is_file():
        raise ValueError("Approved video file is missing from storage")
    video.status = "PUBLISHED"
    video.published_render_id = render.id
    video.published_at = utcnow()
    video.updated_at = utcnow()
    session.add(
        AuditLog(
            actor_type=actor_type,
            actor_id=reviewer_id,
            action="video.published",
            entity_type="video",
            entity_id=str(video.id),
            details={
                "render_id": str(render.id),
                "checksum": render.checksum,
            },
        )
    )
    log_video_event(
        session,
        video_id=video.id,
        event_type="video.published",
        message=f"{reviewer_id} published video '{video.title}'",
        details={
            "render_id": str(render.id),
            "checksum": render.checksum,
            "reviewer_id": reviewer_id,
            "actor_type": actor_type,
        },
    )
    await session.flush()
    return {
        "video_id": str(video.id),
        "render_id": str(render.id),
        "status": video.status,
        "published_at": _iso(video.published_at),
    }
