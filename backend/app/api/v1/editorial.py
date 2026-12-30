from uuid import UUID

from celery.result import AsyncResult
from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select, update

from app.agents.factory import AGENT_DESCRIPTIONS
from app.agents.prompt_loader import PROMPT_FILES
from app.core.celery_app import celery_app
from app.core.exceptions import ApprovalError, WorkflowTransitionError
from app.db.session import AsyncSessionLocal
from app.models import (
    Agent,
    AgentEvent,
    AgentPrompt,
    AgentRun,
    Article,
    ArticleRevision,
    EditorialReview,
    FactCheckReport,
    HumanApproval,
    LLMModelConfig,
    LLMUsage,
    RawNewsItem,
    ResearchReport,
    Source,
    Story,
    StorySource,
    WorkflowTransition,
)
from app.orchestration.transitions import get_transition_history
from app.schemas.editorial import (
    AgentPromptCreate,
    ApprovalDecisionRequest,
    LLMModelConfigUpdate,
    StoryCreateRequest,
)
from app.services.approval_service import (
    list_approvals_for_article,
    publish_article,
    record_human_decision,
)
from app.services.budget_service import get_budget_status, get_usage_summary
from app.services.story_service import create_manual_story
from app.tasks.editorial_tasks import (
    discover_story_candidates as discover_story_candidates_task,
)
from app.tasks.editorial_tasks import run_story_pipeline_task
from app.tasks.editorial_tasks import (
    select_and_start_stories as select_and_start_stories_task,
)


router = APIRouter(
    prefix="/editorial",
    tags=["Editorial"],
)


def _story_dict(story: Story) -> dict:
    return {
        "id": str(story.id),
        "headline": story.headline,
        "description": story.description,
        "category": story.category,
        "status": story.status,
        "priority": story.priority,
        "metadata": story.metadata_json or {},
        "discovered_at": story.discovered_at,
        "updated_at": story.updated_at,
    }


def _article_summary_dict(article: Article) -> dict:
    return {
        "id": str(article.id),
        "story_id": str(article.story_id) if article.story_id else None,
        "title": article.title,
        "slug": article.slug,
        "summary": article.summary,
        "category": article.category,
        "status": article.status,
        "seo_title": article.seo_title,
        "seo_description": article.seo_description,
        "seo_metadata": article.seo_metadata or {},
        "source_urls": article.source_urls or [],
        "featured_image_url": article.featured_image_url,
        "published_at": article.published_at,
        "created_at": article.created_at,
        "updated_at": article.updated_at,
    }


def _article_detail_dict(article: Article) -> dict:
    data = _article_summary_dict(article)
    data["content"] = article.content or {}
    return data


def _research_dict(row: ResearchReport) -> dict:
    return {
        "id": str(row.id),
        "story_id": str(row.story_id),
        "agent_run_id": str(row.agent_run_id) if row.agent_run_id else None,
        "findings": row.findings or {},
        "confidence_score": row.confidence_score,
        "created_at": row.created_at,
    }


def _fact_check_dict(row: FactCheckReport) -> dict:
    return {
        "id": str(row.id),
        "story_id": str(row.story_id),
        "agent_run_id": str(row.agent_run_id) if row.agent_run_id else None,
        "decision": row.decision,
        "risk_level": row.risk_level,
        "report": row.report or {},
        "created_at": row.created_at,
    }


def _review_dict(review: EditorialReview) -> dict:
    return {
        "id": str(review.id),
        "article_id": str(review.article_id),
        "story_id": str(review.story_id) if review.story_id else None,
        "agent_run_id": str(review.agent_run_id) if review.agent_run_id else None,
        "review_type": review.review_type,
        "decision": review.decision,
        "score": review.score,
        "report": review.report or {},
        "requires_human_review": review.requires_human_review,
        "created_at": review.created_at,
    }


def _approval_dict(approval: HumanApproval) -> dict:
    return {
        "id": str(approval.id),
        "article_id": str(approval.article_id),
        "story_id": str(approval.story_id) if approval.story_id else None,
        "decision": approval.decision,
        "reviewer_id": approval.reviewer_id,
        "comments": approval.comments,
        "created_at": approval.created_at,
    }


def _transition_dict(
    transition: WorkflowTransition,
) -> dict:
    return {
        "id": str(transition.id),
        "story_id": str(transition.story_id) if transition.story_id else None,
        "article_id": str(transition.article_id) if transition.article_id else None,
        "from_state": transition.from_state,
        "to_state": transition.to_state,
        "actor_type": transition.actor_type,
        "actor_id": transition.actor_id,
        "reason": transition.reason,
        "details": transition.details,
        "created_at": transition.created_at,
    }


def _agent_run_dict(run: AgentRun, agent_name: str | None = None) -> dict:
    return {
        "id": str(run.id),
        "agent_id": str(run.agent_id),
        "agent_name": agent_name,
        "story_id": str(run.story_id) if run.story_id else None,
        "status": run.status,
        "task_type": run.task_type,
        "started_at": run.started_at,
        "finished_at": run.finished_at,
        "created_at": run.created_at,
        "error_message": run.error_message,
    }


def _model_dict(config: LLMModelConfig) -> dict:
    return {
        "id": str(config.id),
        "task_type": config.task_type,
        "provider": config.provider,
        "model": config.model,
        "temperature": config.temperature,
        "max_output_tokens": config.max_output_tokens,
        "is_active": config.is_active,
        "created_at": config.created_at,
        "updated_at": config.updated_at,
    }


@router.get("/stories")
async def list_stories(
    story_status: str | None = Query(default=None, alias="status"),
    category: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    async with AsyncSessionLocal() as session:
        statement = select(Story)
        if story_status:
            statement = statement.where(Story.status == story_status)
        if category:
            statement = statement.where(Story.category == category)
        statement = (
            statement.order_by(Story.priority.asc(), Story.discovered_at.desc())
            .limit(limit)
            .offset(offset)
        )
        stories = (await session.execute(statement)).scalars().all()
        return [_story_dict(story) for story in stories]


@router.post("/stories", status_code=status.HTTP_201_CREATED)
async def create_story(payload: StoryCreateRequest):
    async with AsyncSessionLocal() as session:
        story = await create_manual_story(
            session,
            headline=payload.headline,
            description=payload.description,
            category=payload.category,
            source_ids=payload.source_ids,
        )
        await session.commit()
        await session.refresh(story)
        result = _story_dict(story)

    if payload.run_now:
        task = run_story_pipeline_task.delay(str(story.id))
        result["task_id"] = task.id
        result["pipeline_status"] = "queued"

    return result


@router.post("/stories/discover", status_code=status.HTTP_202_ACCEPTED)
async def discover_stories(window_hours: int = Query(default=48, ge=1, le=168)):
    task = discover_story_candidates_task.delay(window_hours=window_hours)
    return {
        "message": "Story discovery queued",
        "task_id": task.id,
        "status": "queued",
    }


@router.post("/stories/select", status_code=status.HTTP_202_ACCEPTED)
async def select_stories(limit: int | None = Query(default=None, ge=1, le=20)):
    task = select_and_start_stories_task.delay(limit=limit)
    return {
        "message": "Story selection and pipeline start queued",
        "task_id": task.id,
        "status": "queued",
    }


@router.get("/stories/{story_id}")
async def get_story(story_id: UUID):
    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        if story is None:
            raise HTTPException(status_code=404, detail="Story not found")

        source_rows = (
            await session.execute(
                select(RawNewsItem, Source.name, StorySource.relevance_score)
                .join(StorySource, StorySource.raw_news_item_id == RawNewsItem.id)
                .join(Source, Source.id == RawNewsItem.source_id)
                .where(StorySource.story_id == story_id)
                .order_by(StorySource.relevance_score.desc().nullslast())
            )
        ).all()

        article = (
            await session.execute(
                select(Article)
                .where(Article.story_id == story_id)
                .order_by(Article.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

        research = (
            await session.execute(
                select(ResearchReport)
                .where(ResearchReport.story_id == story_id)
                .order_by(ResearchReport.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

        fact_check = (
            await session.execute(
                select(FactCheckReport)
                .where(FactCheckReport.story_id == story_id)
                .order_by(FactCheckReport.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

        reviews = (
            await session.execute(
                select(EditorialReview)
                .where(EditorialReview.story_id == story_id)
                .order_by(EditorialReview.created_at.desc())
            )
        ).scalars().all()

        transitions = await get_transition_history(session, story_id)

        run_rows = (
            await session.execute(
                select(AgentRun, Agent.name)
                .join(Agent, Agent.id == AgentRun.agent_id)
                .where(AgentRun.story_id == story_id)
                .order_by(AgentRun.created_at.desc())
                .limit(30)
            )
        ).all()

        data = _story_dict(story)
        data.update(
            {
                "sources": [
                    {
                        "id": str(item.id),
                        "source_id": str(item.source_id),
                        "source_name": source_name,
                        "title": item.title,
                        "url": item.url,
                        "summary": item.summary,
                        "category": item.category,
                        "published_at": item.published_at,
                        "relevance_score": relevance_score,
                    }
                    for item, source_name, relevance_score in source_rows
                ],
                "article": _article_detail_dict(article) if article else None,
                "research_report": _research_dict(research) if research else None,
                "fact_check_report": _fact_check_dict(fact_check) if fact_check else None,
                "reviews": [_review_dict(review) for review in reviews],
                "transitions": [_transition_dict(row) for row in transitions],
                "agent_runs": [
                    _agent_run_dict(run, agent_name) for run, agent_name in run_rows
                ],
            }
        )
        return data


@router.post("/stories/{story_id}/run", status_code=status.HTTP_202_ACCEPTED)
async def run_story(story_id: UUID):
    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        if story is None:
            raise HTTPException(status_code=404, detail="Story not found")
        current_status = story.status

    task = run_story_pipeline_task.delay(str(story_id))
    return {
        "message": "Editorial pipeline queued",
        "story_id": str(story_id),
        "current_status": current_status,
        "task_id": task.id,
        "status": "queued",
    }


@router.get("/jobs/{task_id}")
async def get_job_status(task_id: str):
    result = AsyncResult(task_id, app=celery_app)
    response = {"task_id": task_id, "status": result.state}
    if result.successful():
        response["result"] = result.result
    elif result.failed():
        response["error"] = str(result.result)
    return response


@router.get("/articles")
async def list_articles(
    article_status: str | None = Query(default=None, alias="status"),
    category: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    async with AsyncSessionLocal() as session:
        statement = select(Article)
        if article_status:
            statement = statement.where(Article.status == article_status)
        if category:
            statement = statement.where(Article.category == category)
        statement = (
            statement.order_by(Article.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        articles = (await session.execute(statement)).scalars().all()
        return [_article_summary_dict(article) for article in articles]


@router.get("/articles/{article_id}")
async def get_article(article_id: UUID):
    async with AsyncSessionLocal() as session:
        article = await session.get(Article, article_id)
        if article is None:
            raise HTTPException(status_code=404, detail="Article not found")

        revisions = (
            await session.execute(
                select(ArticleRevision)
                .where(ArticleRevision.article_id == article_id)
                .order_by(ArticleRevision.revision_number.asc())
            )
        ).scalars().all()

        reviews = (
            await session.execute(
                select(EditorialReview)
                .where(EditorialReview.article_id == article_id)
                .order_by(EditorialReview.created_at.desc())
            )
        ).scalars().all()

        transitions = (
            await session.execute(
                select(WorkflowTransition)
                .where(WorkflowTransition.article_id == article_id)
                .order_by(WorkflowTransition.created_at.asc())
            )
        ).scalars().all()

        story = await session.get(Story, article.story_id) if article.story_id else None
        approvals = await list_approvals_for_article(session, article_id)

        data = _article_detail_dict(article)
        data.update(
            {
                "story": _story_dict(story) if story else None,
                "revisions": [
                    {
                        "id": str(revision.id),
                        "revision_number": revision.revision_number,
                        "title": revision.title,
                        "content": revision.content,
                        "change_reason": revision.change_reason,
                        "created_at": revision.created_at,
                    }
                    for revision in revisions
                ],
                "reviews": [_review_dict(review) for review in reviews],
                "transitions": [_transition_dict(row) for row in transitions],
                "approvals": [_approval_dict(row) for row in approvals],
            }
        )
        return data


async def _apply_human_decision(
    article_id: UUID, decision: str, payload: ApprovalDecisionRequest | None
):
    async with AsyncSessionLocal() as session:
        try:
            result = await record_human_decision(
                session,
                article_id=article_id,
                decision=decision,
                reviewer_id=payload.reviewer_id if payload else None,
                comments=payload.comments if payload else None,
            )
            await session.commit()
        except (ApprovalError, WorkflowTransitionError) as exc:
            await session.rollback()
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        return result


@router.post("/articles/{article_id}/approve")
async def approve_article(
    article_id: UUID,
    payload: ApprovalDecisionRequest | None = None,
):
    return await _apply_human_decision(article_id, "approved", payload)


@router.post("/articles/{article_id}/reject")
async def reject_article(
    article_id: UUID,
    payload: ApprovalDecisionRequest | None = None,
):
    return await _apply_human_decision(article_id, "rejected", payload)


@router.post("/articles/{article_id}/request-revision")
async def request_article_revision(
    article_id: UUID,
    payload: ApprovalDecisionRequest | None = None,
):
    return await _apply_human_decision(article_id, "needs_revision", payload)


@router.post("/articles/{article_id}/publish")
async def publish(article_id: UUID):
    async with AsyncSessionLocal() as session:
        try:
            result = await publish_article(session, article_id=article_id)
            await session.commit()
        except (ApprovalError, WorkflowTransitionError) as exc:
            await session.rollback()
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        return result


@router.get("/articles/{article_id}/approvals")
async def get_article_approvals(article_id: UUID):
    async with AsyncSessionLocal() as session:
        article = await session.get(Article, article_id)
        if article is None:
            raise HTTPException(status_code=404, detail="Article not found")
        approvals = await list_approvals_for_article(session, article_id)
        return [_approval_dict(approval) for approval in approvals]


@router.get("/agents")
async def list_agents():
    async with AsyncSessionLocal() as session:
        agents = (
            await session.execute(select(Agent).order_by(Agent.name))
        ).scalars().all()
        return [
            {
                "id": str(agent.id),
                "name": agent.name,
                "role": agent.role,
                "description": agent.description,
                "provider": agent.provider,
                "model": agent.model,
                "is_active": agent.is_active,
                "default_description": AGENT_DESCRIPTIONS.get(agent.name),
                "created_at": agent.created_at,
            }
            for agent in agents
        ]


@router.get("/agent-runs")
async def list_agent_runs(
    run_status: str | None = Query(default=None, alias="status"),
    story_id: UUID | None = None,
    agent_name: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    async with AsyncSessionLocal() as session:
        statement = select(AgentRun, Agent.name).join(
            Agent, Agent.id == AgentRun.agent_id
        )
        if run_status:
            statement = statement.where(AgentRun.status == run_status)
        if story_id:
            statement = statement.where(AgentRun.story_id == story_id)
        if agent_name:
            statement = statement.where(Agent.name == agent_name)
        statement = (
            statement.order_by(AgentRun.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = (await session.execute(statement)).all()
        return [
            _agent_run_dict(run, name) for run, name in rows
        ]


@router.get("/agent-runs/{run_id}")
async def get_agent_run(run_id: UUID):
    async with AsyncSessionLocal() as session:
        row = (
            await session.execute(
                select(AgentRun, Agent.name)
                .join(Agent, Agent.id == AgentRun.agent_id)
                .where(AgentRun.id == run_id)
            )
        ).first()
        if row is None:
            raise HTTPException(status_code=404, detail="Agent run not found")

        run, agent_name = row
        events = (
            await session.execute(
                select(AgentEvent)
                .where(AgentEvent.agent_run_id == run_id)
                .order_by(AgentEvent.created_at.asc())
                .limit(200)
            )
        ).scalars().all()
        usages = (
            await session.execute(
                select(LLMUsage)
                .where(LLMUsage.agent_run_id == run_id)
                .order_by(LLMUsage.created_at.asc())
            )
        ).scalars().all()

        data = _agent_run_dict(run, agent_name)
        data.update(
            {
                "input_data": run.input_data or {},
                "output_data": run.output_data,
                "events": [
                    {
                        "id": str(event.id),
                        "event_type": event.event_type,
                        "message": event.message,
                        "details": event.details,
                        "created_at": event.created_at,
                    }
                    for event in events
                ],
                "usage": [
                    {
                        "id": str(usage.id),
                        "provider": usage.provider,
                        "model": usage.model,
                        "input_tokens": usage.input_tokens,
                        "output_tokens": usage.output_tokens,
                        "estimated_cost_usd": usage.estimated_cost_usd,
                        "duration_ms": usage.duration_ms,
                        "created_at": usage.created_at,
                    }
                    for usage in usages
                ],
            }
        )
        return data


@router.get("/usage/budget")
async def get_budget():
    async with AsyncSessionLocal() as session:
        return await get_budget_status(session)


@router.get("/usage/summary")
async def get_usage(
    limit: int = Query(default=50, ge=1, le=200),
):
    async with AsyncSessionLocal() as session:
        return await get_usage_summary(session, limit=limit)


@router.get("/models")
async def list_models():
    async with AsyncSessionLocal() as session:
        configs = (
            await session.execute(
                select(LLMModelConfig).order_by(LLMModelConfig.task_type)
            )
        ).scalars().all()
        return [_model_dict(config) for config in configs]


@router.put("/models")
async def upsert_model(payload: LLMModelConfigUpdate):
    async with AsyncSessionLocal() as session:
        config = (
            await session.execute(
                select(LLMModelConfig)
                .where(LLMModelConfig.task_type == payload.task_type)
                .limit(1)
            )
        ).scalar_one_or_none()
        if config is None:
            config = LLMModelConfig(
                task_type=payload.task_type,
                provider=payload.provider,
                model=payload.model,
                temperature=payload.temperature,
                max_output_tokens=payload.max_output_tokens,
                is_active=payload.is_active,
            )
            session.add(config)
        else:
            config.provider = payload.provider
            config.model = payload.model
            config.temperature = payload.temperature
            config.max_output_tokens = payload.max_output_tokens
            config.is_active = payload.is_active
        await session.commit()
        await session.refresh(config)
        return _model_dict(config)


@router.get("/prompts")
async def list_prompts(agent_name: str | None = None):
    async with AsyncSessionLocal() as session:
        statement = select(AgentPrompt)
        if agent_name:
            statement = statement.where(AgentPrompt.agent_name == agent_name)
        statement = statement.order_by(
            AgentPrompt.agent_name, AgentPrompt.version.desc()
        )
        prompts = (await session.execute(statement)).scalars().all()
        return [
            {
                "id": str(prompt.id),
                "agent_name": prompt.agent_name,
                "version": prompt.version,
                "prompt_text": prompt.prompt_text,
                "is_active": prompt.is_active,
                "created_by": prompt.created_by,
                "created_at": prompt.created_at,
            }
            for prompt in prompts
        ]


@router.post("/prompts", status_code=status.HTTP_201_CREATED)
async def create_prompt(payload: AgentPromptCreate):
    if payload.agent_name not in PROMPT_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown agent name. Valid agents: {', '.join(sorted(PROMPT_FILES))}",
        )

    async with AsyncSessionLocal() as session:
        latest_version = await session.scalar(
            select(func.coalesce(func.max(AgentPrompt.version), 0)).where(
                AgentPrompt.agent_name == payload.agent_name
            )
        )
        await session.execute(
            update(AgentPrompt)
            .where(
                AgentPrompt.agent_name == payload.agent_name,
                AgentPrompt.is_active.is_(True),
            )
            .values(is_active=False)
        )
        prompt = AgentPrompt(
            agent_name=payload.agent_name,
            version=int(latest_version or 0) + 1,
            prompt_text=payload.prompt_text,
            is_active=True,
            created_by=payload.created_by,
        )
        session.add(prompt)
        await session.commit()
        await session.refresh(prompt)
        return {
            "id": str(prompt.id),
            "agent_name": prompt.agent_name,
            "version": prompt.version,
            "prompt_text": prompt.prompt_text,
            "is_active": prompt.is_active,
            "created_by": prompt.created_by,
            "created_at": prompt.created_at,
        }
