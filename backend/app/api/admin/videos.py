from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.admin.deps import get_current_admin, require_editor_csrf
from app.db.session import AsyncSessionLocal
from app.models import Article, SystemEvent, Video
from app.schemas.video.job import (
    TTSVoicePreviewRequest,
    VideoApprovalRequest,
    VideoCreateRequest,
    VideoRenderRequest,
)
from app.services.admin_auth_service import AdminIdentity
from app.services.video import publication_service, video_service
from app.services.video.tts.base import TTSUnavailableError
from app.services.video.tts.preview import synthesize_preview
from app.tasks.video_tasks import (
    generate_video_edit_plan_task,
    generate_video_narration_task,
    generate_video_script_task,
    generate_video_storyboard_task,
    render_video_final_task,
    render_video_preview_task,
)

router = APIRouter(prefix="/videos", tags=["Video Studio"])


def _queue_result(task, video_id: UUID) -> dict:
    return {
        "video_id": str(video_id),
        "task_id": task.id,
        "status": "queued",
    }


@router.get("/eligible-articles")
async def eligible_articles(
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        articles = list(
            (
                await session.execute(
                    select(Article)
                    .where(Article.status.in_(["approved", "published"]))
                    .order_by(Article.updated_at.desc())
                    .limit(100)
                )
            )
            .scalars()
            .all()
        )
        return {
            "items": [
                {
                    "id": str(article.id),
                    "title": article.title,
                    "slug": article.slug,
                    "status": article.status,
                    "category": article.category,
                    "featured_image_url": article.featured_image_url,
                }
                for article in articles
            ]
        }


@router.get("")
async def list_videos(
    status_filter: str | None = Query(default="all", alias="status"),
    article_id: UUID | None = None,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        items = await video_service.list_videos(
            session, status_filter=status_filter, article_id=article_id
        )
        return {"items": items, "total": len(items)}


@router.post("")
async def create_video_project(
    payload: VideoCreateRequest,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    async with AsyncSessionLocal() as session:
        try:
            videos = await video_service.create_video_projects(
                session,
                article_id=payload.article_id,
                formats=list(payload.formats or ["SHORT", "LONG"]),
                actor=identity.email,
            )
            await session.commit()
        except ValueError as exc:
            await session.rollback()
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        details = []
        for video in videos:
            detail = await video_service.get_video_detail(session, video.id)
            if detail:
                details.append(detail)
        return {"videos": details}


@router.post("/tts/preview")
async def preview_tts_voice(
    payload: TTSVoicePreviewRequest,
    _identity: AdminIdentity = Depends(require_editor_csrf),
):
    try:
        return await synthesize_preview(
            provider_id=payload.provider,
            voice=payload.voice,
            speaking_rate=payload.speaking_rate,
            text=payload.text,
        )
    except TTSUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=502, detail=f"Voice preview failed: {exc}"
        ) from exc


@router.get("/{video_id}")
async def video_detail(
    video_id: UUID,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        detail = await video_service.get_video_detail(session, video_id)
        if detail is None:
            raise HTTPException(status_code=404, detail="Video not found")
        return detail


@router.post("/{video_id}/generate-script")
async def request_script(
    video_id: UUID,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    task = generate_video_script_task.delay(str(video_id))
    return _queue_result(task, video_id)


@router.post("/{video_id}/generate-storyboard")
async def request_storyboard(
    video_id: UUID,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    task = generate_video_storyboard_task.delay(str(video_id))
    return _queue_result(task, video_id)


@router.post("/{video_id}/generate-edit-plan")
async def request_edit_plan(
    video_id: UUID,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    task = generate_video_edit_plan_task.delay(str(video_id))
    return _queue_result(task, video_id)


@router.post("/{video_id}/generate-narration")
async def request_narration(
    video_id: UUID,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    task = generate_video_narration_task.delay(str(video_id))
    return _queue_result(task, video_id)


@router.post("/{video_id}/render-preview")
async def request_preview(
    video_id: UUID,
    payload: VideoRenderRequest | None = None,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    task = render_video_preview_task.delay(str(video_id))
    return _queue_result(task, video_id)


@router.post("/{video_id}/render")
async def request_final_render(
    video_id: UUID,
    payload: VideoRenderRequest | None = None,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    task = render_video_final_task.delay(str(video_id))
    return _queue_result(task, video_id)


@router.get("/{video_id}/jobs")
async def video_jobs(
    video_id: UUID,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        video = await session.get(Video, video_id)
        if video is None:
            raise HTTPException(status_code=404, detail="Video not found")
        events = list(
            (
                await session.execute(
                    select(SystemEvent)
                    .where(
                        SystemEvent.entity_type == "video",
                        SystemEvent.entity_id == str(video_id),
                    )
                    .order_by(SystemEvent.created_at.desc())
                    .limit(30)
                )
            )
            .scalars()
            .all()
        )
        detail = await video_service.get_video_detail(session, video_id)
        return {
            "video": detail,
            "events": [
                {
                    "id": str(event.id),
                    "event_type": event.event_type,
                    "severity": event.severity,
                    "message": event.message,
                    "details": event.details or {},
                    "created_at": event.created_at.isoformat()
                    if event.created_at
                    else None,
                }
                for event in events
            ],
        }


async def _decision_response(
    *,
    video_id: UUID,
    decision: str,
    identity: AdminIdentity,
    payload: VideoApprovalRequest | None,
) -> dict:
    async with AsyncSessionLocal() as session:
        try:
            result = await publication_service.record_video_approval(
                session,
                video_id=video_id,
                decision=decision,
                reviewer_id=identity.email,
                comments=payload.comments if payload else None,
                render_id=payload.render_id if payload else None,
            )
            await session.commit()
        except ValueError as exc:
            await session.rollback()
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        detail = await video_service.get_video_detail(session, video_id)
        return {"result": result, "video": detail}


@router.post("/{video_id}/approve")
async def approve_video(
    video_id: UUID,
    payload: VideoApprovalRequest | None = None,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    return await _decision_response(
        video_id=video_id,
        decision="approved",
        identity=identity,
        payload=payload,
    )


@router.post("/{video_id}/request-revision")
async def request_video_revision(
    video_id: UUID,
    payload: VideoApprovalRequest | None = None,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    return await _decision_response(
        video_id=video_id,
        decision="needs_revision",
        identity=identity,
        payload=payload,
    )


@router.post("/{video_id}/reject")
async def reject_video(
    video_id: UUID,
    payload: VideoApprovalRequest | None = None,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    return await _decision_response(
        video_id=video_id,
        decision="rejected",
        identity=identity,
        payload=payload,
    )


@router.post("/{video_id}/publish")
async def publish_video(
    video_id: UUID,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    async with AsyncSessionLocal() as session:
        try:
            result = await publication_service.publish_video(
                session, video_id=video_id, reviewer_id=identity.email
            )
            await session.commit()
        except ValueError as exc:
            await session.rollback()
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        detail = await video_service.get_video_detail(session, video_id)
        return {"result": result, "video": detail}
