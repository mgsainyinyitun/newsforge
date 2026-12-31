import asyncio
import json
import time
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select, update

from app.agents.factory import (
    AGENT_DESCRIPTIONS,
    TASK_DEFAULTS,
    TASK_MODEL_ATTR,
    default_model_for_task,
)
from app.agents.prompt_loader import PROMPT_FILES, load_prompt_file
from app.api.admin.auth import router as auth_router
from app.api.admin.deps import (
    get_current_admin,
    require_administrator,
    require_editor_csrf,
    require_admin_csrf,
)
from app.core.config import settings
from app.core.exceptions import AdminOperationError, ApprovalError
from app.core.llm_config import (
    SUPPORTED_PROVIDERS,
    normalize_provider,
    provider_base_url,
    provider_is_configured,
)
from app.db.session import AsyncSessionLocal
from app.models import (
    AgentPrompt,
    AgentRun,
    AuditLog,
    LLMModelConfig,
    Story,
    SystemEvent,
)
from app.schemas.admin import (
    AgentPauseRequest,
    ApprovalDecisionRequest,
    ArticleUpdateRequest,
    JobUpdateRequest,
    ModelConfigUpsertRequest,
    PromptCreateRequest,
    RuntimeSettingsUpdateRequest,
)
from app.services.admin_auth_service import AdminIdentity
from app.services.agent_admin_service import (
    _duration_ms,
    _iso,
    _output_summary,
    get_agent,
    get_agent_detail,
    list_agents_overview,
    retry_agent_run,
)
from app.services.agent_control_service import (
    AGENT_SEEDS,
    ensure_default_agents,
    set_agent_active,
    set_agent_paused,
)
from app.services.analytics_service import get_usage_analytics
from app.services.approval_review_service import (
    decide_approval,
    get_review_payload,
    list_approval_items,
    list_research_items,
    place_article_on_hold,
    publish_after_approval,
    update_article_content,
)
from app.services.dashboard_service import get_overview
from app.services.events_service import events_since, list_events, list_events_page
from app.services.health_service import get_system_health
from app.services.scheduler_service import (
    ensure_default_jobs,
    list_job_executions,
    run_job_now,
    serialize_job,
    update_job,
)
from app.services.settings_service import (
    env_default_settings,
    get_effective_settings,
    update_runtime_settings,
)
from app.services.video.tts.factory import google_tts_configured
from app.services.video.tts.voices import TTS_VOICE_OPTIONS
from app.services.workflow_service import (
    get_workflow_detail,
    get_workflows_board,
    retry_story,
)

router = APIRouter(prefix="/admin", tags=["Mission Control"])
router.include_router(auth_router)

EVENT_SOURCES = {"system", "agent", "workflow", "admin", "ingestion", "video"}
EVENT_SEVERITIES = {"debug", "info", "warning", "error", "critical"}


def _add_audit(
    session,
    *,
    actor: str,
    action: str,
    entity_type: str,
    entity_id: str | None,
    details: dict | None = None,
) -> None:
    session.add(
        AuditLog(
            actor_type="admin",
            actor_id=actor,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=details,
        )
    )


def _add_event(
    session,
    *,
    event_type: str,
    source: str,
    message: str,
    severity: str = "info",
    details: dict | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
) -> None:
    session.add(
        SystemEvent(
            event_type=event_type,
            severity=severity,
            source=source,
            message=message,
            details=details,
            entity_type=entity_type,
            entity_id=entity_id,
        )
    )


async def _settings_payload(session) -> dict:
    effective = await get_effective_settings(session)
    defaults = env_default_settings()
    configs = {
        row.task_type: row
        for row in (
            await session.execute(select(LLMModelConfig))
        ).scalars().all()
    }
    models: list[dict] = []
    for task_type in TASK_MODEL_ATTR:
        row = configs.get(task_type)
        env_default = default_model_for_task(task_type)
        models.append(
            {
                "task_type": task_type,
                "provider": row.provider if row is not None else "deepseek",
                "model": row.model if row is not None else env_default,
                "env_default_model": env_default,
                "temperature": row.temperature if row is not None else None,
                "max_output_tokens": row.max_output_tokens if row is not None else None,
                "is_active": row.is_active if row is not None else True,
                "source": "database" if row is not None else "env_default",
                "updated_at": _iso(row.updated_at) if row is not None else None,
            }
        )

    prompts: list[dict] = []
    for agent_name, role, task_type in AGENT_SEEDS:
        row = await session.scalar(
            select(AgentPrompt)
            .where(AgentPrompt.agent_name == agent_name)
            .where(AgentPrompt.is_active.is_(True))
            .order_by(AgentPrompt.version.desc())
            .limit(1)
        )
        if row is not None:
            prompt_text = row.prompt_text
            version = row.version
            prompt_source = "database"
            created_by = row.created_by
            created_at = _iso(row.created_at)
        else:
            prompt_source = "file"
            version = 0
            created_by = None
            created_at = None
            try:
                prompt_text = load_prompt_file(agent_name)
            except (KeyError, OSError, ValueError):
                prompt_text = ""
        config = configs.get(task_type)
        prompts.append(
            {
                "agent_name": agent_name,
                "role": role,
                "description": AGENT_DESCRIPTIONS.get(agent_name),
                "task_type": task_type,
                "resolved_model": (
                    config.model if config is not None else default_model_for_task(task_type)
                ),
                "prompt_source": prompt_source,
                "prompt_version": version,
                "prompt_text": prompt_text,
                "prompt_created_by": created_by,
                "prompt_created_at": created_at,
            }
        )

    provider_labels = {"deepseek": "DeepSeek", "opencode": "OpenCode"}
    configured_providers = [
        provider for provider in SUPPORTED_PROVIDERS if provider_is_configured(provider)
    ]
    return {
        "runtime": effective,
        "runtime_defaults": defaults,
        "models": models,
        "default_routing": TASK_DEFAULTS,
        "prompts": prompts,
        "video_tts": {
            "google_configured": google_tts_configured(),
            "providers": [
                {
                    "id": "google",
                    "label": "Google Cloud TTS",
                    "configured": google_tts_configured(),
                },
                {
                    "id": "edge",
                    "label": "Edge TTS (fallback)",
                    "configured": True,
                },
            ],
            "voices": TTS_VOICE_OPTIONS,
        },
        "system": {
            "environment": settings.app_env,
            "provider": configured_providers[0] if configured_providers else "deepseek",
            "api_key_configured": bool(configured_providers),
            "providers": [
                {
                    "id": provider,
                    "label": provider_labels.get(provider, provider),
                    "configured": provider_is_configured(provider),
                    "base_url": provider_base_url(provider),
                }
                for provider in SUPPORTED_PROVIDERS
            ],
        },
    }


@router.get("/dashboard")
async def dashboard(
    range_key: str | None = Query(default=None, alias="range"),
    date_from: str | None = None,
    date_to: str | None = None,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        try:
            data = await get_overview(
                session,
                range_key=range_key,
                date_from=date_from,
                date_to=date_to,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        await session.commit()
        return data


@router.get("/agents")
async def list_agents(_identity: AdminIdentity = Depends(get_current_admin)):
    async with AsyncSessionLocal() as session:
        agents = await list_agents_overview(session)
        await session.commit()
        return {
            "items": agents,
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }


@router.get("/agents/{agent_id}")
async def agent_detail(
    agent_id: UUID,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        data = await get_agent_detail(session, agent_id)
        if data is None:
            raise HTTPException(status_code=404, detail="Agent not found")
        await session.commit()
        return data


@router.get("/agents/{agent_id}/runs")
async def agent_runs(
    agent_id: UUID,
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        agent = await get_agent(session, agent_id)
        if agent is None:
            raise HTTPException(status_code=404, detail="Agent not found")
        conditions = [AgentRun.agent_id == agent.id]
        if status_filter and status_filter != "all":
            conditions.append(AgentRun.status == status_filter)
        total = int(
            await session.scalar(
                select(func.count(AgentRun.id)).where(*conditions)
            )
            or 0
        )
        rows = (
            await session.execute(
                select(AgentRun, Story.headline)
                .outerjoin(Story, Story.id == AgentRun.story_id)
                .where(*conditions)
                .order_by(AgentRun.created_at.desc())
                .limit(limit)
                .offset(offset)
            )
        ).all()
        await session.commit()
        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [
                {
                    "id": str(run.id),
                    "status": run.status,
                    "task_type": run.task_type,
                    "story_id": str(run.story_id) if run.story_id else None,
                    "story_headline": headline,
                    "started_at": _iso(run.started_at),
                    "finished_at": _iso(run.finished_at),
                    "duration_ms": _duration_ms(run.started_at, run.finished_at),
                    "error_message": run.error_message,
                    "output_summary": _output_summary(run.output_data),
                    "retryable": run.status == "failed" and run.story_id is not None,
                }
                for run, headline in rows
            ],
        }


async def _agent_control_response(
    session,
    *,
    agent_id: UUID,
    action: str,
) -> dict:
    data = await get_agent_detail(session, agent_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    return {"action": action, "agent": data}


@router.post("/agents/{agent_id}/pause")
async def pause_agent(
    agent_id: UUID,
    payload: AgentPauseRequest | None = None,
    identity: AdminIdentity = Depends(require_admin_csrf),
):
    async with AsyncSessionLocal() as session:
        agent = await get_agent(session, agent_id)
        if agent is None:
            raise HTTPException(status_code=404, detail="Agent not found")
        reason = (payload.reason if payload else None) or "Paused by administrator"
        state = await set_agent_paused(
            session, agent, paused=True, actor=identity.email, reason=reason
        )
        _add_audit(
            session,
            actor=identity.email,
            action="agent.paused",
            entity_type="agent",
            entity_id=str(agent.id),
            details={"reason": state.paused_reason},
        )
        _add_event(
            session,
            event_type="agent.paused",
            source="admin",
            message=f"{identity.email} paused agent '{agent.name}': {reason}",
            severity="warning",
            details={"agent_id": str(agent.id), "reason": reason},
            entity_type="agent",
            entity_id=str(agent.id),
        )
        await session.commit()
        return await _agent_control_response(
            session, agent_id=agent_id, action="paused"
        )


@router.post("/agents/{agent_id}/resume")
async def resume_agent(
    agent_id: UUID,
    identity: AdminIdentity = Depends(require_admin_csrf),
):
    async with AsyncSessionLocal() as session:
        agent = await get_agent(session, agent_id)
        if agent is None:
            raise HTTPException(status_code=404, detail="Agent not found")
        await set_agent_paused(session, agent, paused=False, actor=identity.email)
        _add_audit(
            session,
            actor=identity.email,
            action="agent.resumed",
            entity_type="agent",
            entity_id=str(agent.id),
        )
        _add_event(
            session,
            event_type="agent.resumed",
            source="admin",
            message=f"{identity.email} resumed agent '{agent.name}'",
            details={"agent_id": str(agent.id)},
            entity_type="agent",
            entity_id=str(agent.id),
        )
        await session.commit()
        return await _agent_control_response(
            session, agent_id=agent_id, action="resumed"
        )


@router.post("/agents/{agent_id}/enable")
async def enable_agent(
    agent_id: UUID,
    identity: AdminIdentity = Depends(require_admin_csrf),
):
    async with AsyncSessionLocal() as session:
        agent = await get_agent(session, agent_id)
        if agent is None:
            raise HTTPException(status_code=404, detail="Agent not found")
        await set_agent_active(session, agent, is_active=True)
        _add_audit(
            session,
            actor=identity.email,
            action="agent.enabled",
            entity_type="agent",
            entity_id=str(agent.id),
        )
        _add_event(
            session,
            event_type="agent.enabled",
            source="admin",
            message=f"{identity.email} enabled agent '{agent.name}' for new work",
            details={"agent_id": str(agent.id)},
            entity_type="agent",
            entity_id=str(agent.id),
        )
        await session.commit()
        return await _agent_control_response(
            session, agent_id=agent_id, action="enabled"
        )


@router.post("/agents/{agent_id}/disable")
async def disable_agent(
    agent_id: UUID,
    identity: AdminIdentity = Depends(require_admin_csrf),
):
    async with AsyncSessionLocal() as session:
        agent = await get_agent(session, agent_id)
        if agent is None:
            raise HTTPException(status_code=404, detail="Agent not found")
        await set_agent_active(session, agent, is_active=False)
        _add_audit(
            session,
            actor=identity.email,
            action="agent.disabled",
            entity_type="agent",
            entity_id=str(agent.id),
        )
        _add_event(
            session,
            event_type="agent.disabled",
            source="admin",
            message=(
                f"{identity.email} disabled agent '{agent.name}' for new work "
                "(running tasks are not interrupted)"
            ),
            severity="warning",
            details={"agent_id": str(agent.id)},
            entity_type="agent",
            entity_id=str(agent.id),
        )
        await session.commit()
        return await _agent_control_response(
            session, agent_id=agent_id, action="disabled"
        )


@router.post("/agents/{agent_id}/runs/{run_id}/retry")
async def retry_agent(
    agent_id: UUID,
    run_id: UUID,
    identity: AdminIdentity = Depends(require_admin_csrf),
):
    async with AsyncSessionLocal() as session:
        run = await session.get(AgentRun, run_id)
        if run is None or run.agent_id != agent_id:
            raise HTTPException(status_code=404, detail="Agent run not found")
        try:
            result = await retry_agent_run(session, run_id=run_id, actor=identity.email)
        except AdminOperationError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        return result


@router.get("/approvals")
async def approvals_list(
    status_filter: str | None = Query(default="pending_approval", alias="status"),
    q: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        return await list_approval_items(
            session,
            status=status_filter,
            q=q,
            limit=limit,
            offset=offset,
        )


@router.get("/approvals/{article_id}")
async def approval_detail(
    article_id: UUID,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        payload = await get_review_payload(session, article_id)
        if payload is None:
            raise HTTPException(status_code=404, detail="Article not found")
        return payload


async def _decision_endpoint(
    *,
    article_id: UUID,
    decision: str,
    comments: str | None,
    identity: AdminIdentity,
) -> dict:
    async with AsyncSessionLocal() as session:
        try:
            result = await decide_approval(
                session,
                article_id=article_id,
                decision=decision,
                actor=identity.email,
                comments=comments,
            )
        except ApprovalError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        await session.commit()
        review = await get_review_payload(session, article_id)
        return {"result": result, "review": review}


@router.post("/approvals/{article_id}/approve")
async def approve_article(
    article_id: UUID,
    payload: ApprovalDecisionRequest | None = None,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    return await _decision_endpoint(
        article_id=article_id,
        decision="approved",
        comments=payload.comments if payload else None,
        identity=identity,
    )


@router.post("/approvals/{article_id}/reject")
async def reject_article(
    article_id: UUID,
    payload: ApprovalDecisionRequest | None = None,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    return await _decision_endpoint(
        article_id=article_id,
        decision="rejected",
        comments=payload.comments if payload else None,
        identity=identity,
    )


@router.post("/approvals/{article_id}/revision")
async def request_revision(
    article_id: UUID,
    payload: ApprovalDecisionRequest | None = None,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    return await _decision_endpoint(
        article_id=article_id,
        decision="needs_revision",
        comments=payload.comments if payload else "Revision requested from Mission Control",
        identity=identity,
    )


@router.post("/approvals/{article_id}/hold")
async def hold_article(
    article_id: UUID,
    payload: ApprovalDecisionRequest | None = None,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    async with AsyncSessionLocal() as session:
        try:
            result = await place_article_on_hold(
                session,
                article_id=article_id,
                actor=identity.email,
                comments=payload.comments if payload else None,
            )
        except ApprovalError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        await session.commit()
        review = await get_review_payload(session, article_id)
        return {"result": result, "review": review}


@router.post("/approvals/{article_id}/publish")
async def publish_approved_article(
    article_id: UUID,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    async with AsyncSessionLocal() as session:
        try:
            result = await publish_after_approval(
                session, article_id=article_id, actor=identity.email
            )
        except ApprovalError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        await session.commit()
        review = await get_review_payload(session, article_id)
        return {"result": result, "review": review}


@router.get("/articles")
async def articles_list(
    status_filter: str | None = Query(default="all", alias="status"),
    q: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        return await list_approval_items(
            session,
            status=status_filter or "all",
            q=q,
            limit=limit,
            offset=offset,
        )


@router.get("/articles/{article_id}")
async def article_detail(
    article_id: UUID,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        payload = await get_review_payload(session, article_id)
        if payload is None:
            raise HTTPException(status_code=404, detail="Article not found")
        return payload


@router.patch("/articles/{article_id}")
async def edit_article(
    article_id: UUID,
    payload: ArticleUpdateRequest,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No changed fields supplied")
    async with AsyncSessionLocal() as session:
        try:
            result = await update_article_content(
                session,
                article_id=article_id,
                payload=updates,
                actor=identity.email,
            )
        except ApprovalError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        await session.commit()
        review = await get_review_payload(session, article_id)
        return {"result": result, "review": review}


@router.get("/workflows")
async def workflows_board(
    status_filter: str | None = Query(default="all", alias="status"),
    q: str | None = None,
    limit_per_column: int = Query(default=25, ge=1, le=100),
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        board = await get_workflows_board(
            session,
            status=status_filter,
            q=q,
            limit_per_column=limit_per_column,
        )
        await session.commit()
        return board


@router.get("/workflows/{story_id}")
async def workflow_detail(
    story_id: UUID,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        payload = await get_workflow_detail(session, story_id)
        if payload is None:
            raise HTTPException(status_code=404, detail="Story not found")
        await session.commit()
        return payload


@router.post("/workflows/{story_id}/retry")
async def retry_failed_story(
    story_id: UUID,
    identity: AdminIdentity = Depends(require_editor_csrf),
):
    async with AsyncSessionLocal() as session:
        try:
            result = await retry_story(
                session, story_id=story_id, actor=identity.email
            )
        except AdminOperationError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        return result


@router.get("/research")
async def research_feed(
    limit: int = Query(default=20, ge=1, le=50),
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        items = await list_research_items(session, limit=limit)
        await session.commit()
        return {"items": items, "generated_at": datetime.now(timezone.utc).isoformat()}


@router.get("/usage")
async def usage_analytics(
    range_key: str | None = Query(default=None, alias="range"),
    date_from: str | None = None,
    date_to: str | None = None,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        try:
            return await get_usage_analytics(
                session,
                range_key=range_key,
                date_from=date_from,
                date_to=date_to,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/jobs")
async def jobs_list(
    request: Request,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        jobs = await ensure_default_jobs(session)
        executions = await list_job_executions(session, limit=50)
        await session.commit()
        beat_heartbeat = None
        try:
            beat_heartbeat = await request.app.state.redis.get("nf:beat:heartbeat")
        except Exception:
            beat_heartbeat = None
        return {
            "jobs": [serialize_job(job) for job in jobs],
            "executions": executions,
            "beat": {
                "heartbeat": beat_heartbeat,
                "running": bool(beat_heartbeat),
            },
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }


@router.get("/jobs/executions")
async def job_executions(
    limit: int = Query(default=50, ge=1, le=200),
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async with AsyncSessionLocal() as session:
        return {
            "items": await list_job_executions(session, limit=limit),
        }


@router.put("/jobs/{job_name}")
async def edit_job(
    job_name: str,
    payload: JobUpdateRequest,
    identity: AdminIdentity = Depends(require_admin_csrf),
):
    async with AsyncSessionLocal() as session:
        try:
            job = await update_job(
                session,
                job_name=job_name,
                enabled=payload.enabled,
                interval_minutes=payload.interval_minutes,
                actor=identity.email,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if job is None:
            raise HTTPException(status_code=404, detail="Scheduled job not found")
        _add_audit(
            session,
            actor=identity.email,
            action="scheduler.job_updated",
            entity_type="scheduled_job",
            entity_id=job.job_name,
            details={
                "enabled": job.enabled,
                "interval_minutes": job.interval_minutes,
            },
        )
        await session.commit()
        return {"job": serialize_job(job)}


@router.post("/jobs/{job_name}/run")
async def run_job(
    job_name: str,
    identity: AdminIdentity = Depends(require_admin_csrf),
):
    async with AsyncSessionLocal() as session:
        try:
            result = await run_job_now(
                session, job_name=job_name, actor=identity.email
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if result is None:
            raise HTTPException(status_code=404, detail="Scheduled job not found")
        _add_audit(
            session,
            actor=identity.email,
            action="scheduler.job_run_requested",
            entity_type="scheduled_job",
            entity_id=job_name,
            details={"task_id": result["task_id"]},
        )
        await session.commit()
        return result


@router.get("/events")
async def events_feed(
    limit: int = Query(default=100, ge=1, le=200),
    source: str | None = None,
    severity: str | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    before_at: datetime | None = None,
    before_id: UUID | None = None,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    sources = None
    if source and source.strip() and source.strip() != "all":
        sources = {
            token.strip().lower()
            for token in source.split(",")
            if token.strip()
        }
        unknown = sources - EVENT_SOURCES
        if unknown:
            raise HTTPException(
                status_code=400,
                detail=f"Unknown event source(s): {', '.join(sorted(unknown))}",
            )
    if severity and severity not in EVENT_SEVERITIES:
        raise HTTPException(status_code=400, detail="Unknown severity filter")
    if since is not None and since.tzinfo is None:
        since = since.replace(tzinfo=timezone.utc)
    if until is not None and until.tzinfo is None:
        until = until.replace(tzinfo=timezone.utc)
    if before_at is not None and before_at.tzinfo is None:
        before_at = before_at.replace(tzinfo=timezone.utc)
    if before_id is not None and before_at is None:
        raise HTTPException(
            status_code=400, detail="before_id requires before_at"
        )
    async with AsyncSessionLocal() as session:
        items, has_more = await list_events_page(
            session,
            limit=limit,
            since=since,
            until=until,
            before_at=before_at,
            before_id=before_id,
            sources=sources,
            severity=severity,
        )
        next_cursor = None
        if has_more and items:
            next_cursor = {
                "created_at": items[-1]["created_at"],
                "id": items[-1]["id"],
            }
        return {
            "items": items,
            "has_more": has_more,
            "next_cursor": next_cursor,
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }


@router.get("/events/stream")
async def events_stream(
    request: Request,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    async def event_generator():
        cursor = datetime.now(timezone.utc)
        seen: list[str] = []
        last_keepalive = time.monotonic()
        yield "retry: 3000\n\n"
        while True:
            if await request.is_disconnected():
                break
            try:
                async with AsyncSessionLocal() as session:
                    events = await events_since(
                        session,
                        since=cursor - timedelta(microseconds=1),
                        limit=100,
                    )
            except Exception as exc:
                payload = {"type": "stream_error", "message": str(exc)[:500]}
                yield f"event: stream_error\ndata: {json.dumps(payload)}\n\n"
                await asyncio.sleep(5)
                continue
            new_events = []
            for event in events:
                key = f"{event.get('kind')}:{event.get('id')}"
                if key in seen:
                    continue
                seen.append(key)
                new_events.append(event)
                created = event.get("created_at")
                if created:
                    try:
                        parsed = datetime.fromisoformat(created.replace("Z", "+00:00"))
                        if parsed.tzinfo is None:
                            parsed = parsed.replace(tzinfo=timezone.utc)
                        if parsed > cursor:
                            cursor = parsed
                    except ValueError:
                        pass
            if len(seen) > 1000:
                seen = seen[-500:]
            for event in new_events:
                yield (
                    f"event: {event.get('kind', 'event')}\n"
                    f"data: {json.dumps(event, default=str)}\n\n"
                )
            if time.monotonic() - last_keepalive >= 15:
                yield ": keepalive\n\n"
                last_keepalive = time.monotonic()
            await asyncio.sleep(2)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/health")
async def system_health(
    request: Request,
    _identity: AdminIdentity = Depends(get_current_admin),
):
    redis = getattr(request.app.state, "redis", None)
    async with AsyncSessionLocal() as session:
        if redis is None:
            raise HTTPException(status_code=503, detail="Redis is not initialized")
        return await get_system_health(session, redis)


@router.get("/settings")
async def get_settings(
    _identity: AdminIdentity = Depends(require_administrator),
):
    async with AsyncSessionLocal() as session:
        return await _settings_payload(session)


@router.put("/settings")
async def put_settings(
    payload: RuntimeSettingsUpdateRequest,
    identity: AdminIdentity = Depends(require_admin_csrf),
):
    updates = payload.model_dump(exclude_unset=True, exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No setting values supplied")
    async with AsyncSessionLocal() as session:
        previous = await get_effective_settings(session)
        try:
            updated = await update_runtime_settings(
                session, updates=updates, actor=identity.email
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        changes = {
            key: {"from": previous.get(key), "to": updated.get(key)}
            for key in updates
            if previous.get(key) != updated.get(key)
        }
        _add_audit(
            session,
            actor=identity.email,
            action="settings.runtime_updated",
            entity_type="settings",
            entity_id="runtime",
            details={"changes": changes},
        )
        _add_event(
            session,
            event_type="settings.runtime_updated",
            source="admin",
            message=(
                f"{identity.email} updated runtime settings: "
                f"{', '.join(sorted(changes))}"
            ),
            details={"changes": changes},
            entity_type="settings",
            entity_id="runtime",
        )
        await session.commit()
        return await _settings_payload(session)


@router.put("/settings/models")
async def put_model_config(
    payload: ModelConfigUpsertRequest,
    identity: AdminIdentity = Depends(require_admin_csrf),
):
    if payload.task_type not in TASK_MODEL_ATTR:
        raise HTTPException(
            status_code=400,
            detail=(
                "Unknown task type. Valid task types: "
                + ", ".join(sorted(TASK_MODEL_ATTR))
            ),
        )
    provider = normalize_provider(payload.provider)
    if provider not in SUPPORTED_PROVIDERS:
        raise HTTPException(
            status_code=400,
            detail=(
                "Unsupported provider. Valid providers: "
                + ", ".join(SUPPORTED_PROVIDERS)
            ),
        )
    async with AsyncSessionLocal() as session:
        config = (
            await session.execute(
                select(LLMModelConfig)
                .where(LLMModelConfig.task_type == payload.task_type)
                .limit(1)
            )
        ).scalar_one_or_none()
        previous = (
            {
                "provider": config.provider,
                "model": config.model,
                "temperature": config.temperature,
                "max_output_tokens": config.max_output_tokens,
                "is_active": config.is_active,
            }
            if config is not None
            else None
        )
        if config is None:
            config = LLMModelConfig(
                task_type=payload.task_type,
                provider=provider,
                model=payload.model,
                temperature=payload.temperature,
                max_output_tokens=payload.max_output_tokens,
                is_active=payload.is_active,
            )
            session.add(config)
        else:
            config.provider = provider
            config.model = payload.model
            config.temperature = payload.temperature
            config.max_output_tokens = payload.max_output_tokens
            config.is_active = payload.is_active
        await session.flush()
        _add_audit(
            session,
            actor=identity.email,
            action="settings.model_updated",
            entity_type="llm_model_config",
            entity_id=payload.task_type,
            details={
                "previous": previous,
                "new": {
                    "provider": config.provider,
                    "model": config.model,
                    "temperature": config.temperature,
                    "max_output_tokens": config.max_output_tokens,
                    "is_active": config.is_active,
                },
            },
        )
        _add_event(
            session,
            event_type="settings.model_updated",
            source="admin",
            message=(
                f"{identity.email} updated model for '{payload.task_type}' "
                f"to {provider}/{payload.model}"
            ),
            details={"task_type": payload.task_type, "model": payload.model},
            entity_type="llm_model_config",
            entity_id=payload.task_type,
        )
        await session.commit()
        return await _settings_payload(session)


@router.post("/settings/prompts", status_code=status.HTTP_201_CREATED)
async def create_prompt_version(
    payload: PromptCreateRequest,
    identity: AdminIdentity = Depends(require_admin_csrf),
):
    if payload.agent_name not in PROMPT_FILES:
        raise HTTPException(
            status_code=400,
            detail=(
                "Unknown agent name. Valid agents: "
                + ", ".join(sorted(PROMPT_FILES))
            ),
        )
    if payload.prompt_text.strip() == "":
        raise HTTPException(status_code=400, detail="prompt_text cannot be empty")
    async with AsyncSessionLocal() as session:
        latest_version = await session.scalar(
            select(func.coalesce(func.max(AgentPrompt.version), 0)).where(
                AgentPrompt.agent_name == payload.agent_name
            )
        )
        await session.execute(
            update(AgentPrompt)
            .where(AgentPrompt.agent_name == payload.agent_name)
            .where(AgentPrompt.is_active.is_(True))
            .values(is_active=False)
        )
        prompt = AgentPrompt(
            agent_name=payload.agent_name,
            version=int(latest_version or 0) + 1,
            prompt_text=payload.prompt_text,
            is_active=True,
            created_by=identity.email,
        )
        session.add(prompt)
        await session.flush()
        _add_audit(
            session,
            actor=identity.email,
            action="settings.prompt_version_created",
            entity_type="agent_prompt",
            entity_id=payload.agent_name,
            details={"agent_name": payload.agent_name, "version": prompt.version},
        )
        _add_event(
            session,
            event_type="settings.prompt_version_created",
            source="admin",
            message=(
                f"{identity.email} created prompt version {prompt.version} "
                f"for '{payload.agent_name}'"
            ),
            details={
                "agent_name": payload.agent_name,
                "version": prompt.version,
            },
            entity_type="agent_prompt",
            entity_id=payload.agent_name,
        )
        await session.commit()
        return await _settings_payload(session)


@router.get("/audit-logs")
async def audit_logs(
    actor: str | None = None,
    action: str | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _identity: AdminIdentity = Depends(require_administrator),
):
    conditions = []
    if actor:
        conditions.append(AuditLog.actor_id.ilike(f"%{actor.strip()}%"))
    if action:
        conditions.append(AuditLog.action.ilike(f"%{action.strip()}%"))
    if entity_type:
        conditions.append(AuditLog.entity_type == entity_type.strip())
    if entity_id:
        conditions.append(AuditLog.entity_id == entity_id.strip())
    async with AsyncSessionLocal() as session:
        total = int(
            await session.scalar(
                select(func.count(AuditLog.id)).where(*conditions)
            )
            or 0
        )
        rows = (
            await session.execute(
                select(AuditLog)
                .where(*conditions)
                .order_by(AuditLog.created_at.desc())
                .limit(limit)
                .offset(offset)
            )
        ).scalars().all()
        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [
                {
                    "id": str(row.id),
                    "actor_type": row.actor_type,
                    "actor_id": row.actor_id,
                    "action": row.action,
                    "entity_type": row.entity_type,
                    "entity_id": row.entity_id,
                    "details": row.details or {},
                    "created_at": _iso(row.created_at),
                }
                for row in rows
            ],
        }
