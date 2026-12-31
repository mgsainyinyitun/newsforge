import json
import logging
import re
from datetime import datetime, timezone
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.editor_in_chief import build_editor_in_chief_agent
from app.agents.editorial_qa import build_editorial_qa_agent
from app.agents.fact_checker import build_fact_checker_agent
from app.agents.journalist import build_journalist_agent
from app.agents.researcher import build_researcher_agent
from app.agents.seo_agent import build_seo_agent
from app.core.exceptions import (
    AgentControlError,
    AgentExecutionError,
    BudgetExceededError,
    ConcurrencyLimitError,
    WorkflowTransitionError,
)
from app.db.session import AsyncSessionLocal
from app.models import (
    Article,
    ArticleRevision,
    ArticleSource,
    EditorialReview,
    FactCheckReport as FactCheckReportRow,
    RawNewsItem,
    ResearchReport as ResearchReportRow,
    Story,
)
from app.orchestration.retry_policy import run_with_retries
from app.orchestration.state_machine import (
    FAILED,
    NEEDS_REVISION,
    ON_HOLD,
    PENDING_APPROVAL,
    QA_REVIEW,
    WRITING,
    can_transition,
    normalize_state,
)
from app.orchestration.transitions import transition_story
from app.schemas.article import ArticleDraft
from app.schemas.editorial_qa import EditorInChiefReport, QAReport
from app.schemas.fact_check import FactCheckReport
from app.schemas.research import ResearchReport
from app.schemas.seo import SEOResult
from app.services import (
    agent_service,
    evidence_service,
    image_service,
    settings_service,
    story_service,
)
from app.tools.research_tools import ResearchToolset

logger = logging.getLogger(__name__)


async def _runtime_limits() -> dict[str, Any]:
    return await settings_service.get_runtime_limits()

STAGES = [
    "research",
    "fact_check",
    "writing",
    "qa_review",
    "seo",
    "editor_in_chief",
]

STAGE_STATES = {
    "research": "researching",
    "fact_check": "fact_checking",
    "writing": "writing",
    "qa_review": "qa_review",
    "seo": "qa_review",
    "editor_in_chief": "qa_review",
}

STATUS_DEFAULT_STAGE = {
    "discovered": "research",
    "researching": "research",
    "fact_checking": "fact_check",
    "writing": "writing",
    "qa_review": "qa_review",
}

STOP_STATUSES = {
    PENDING_APPROVAL,
    "approved",
    "published",
    "rejected",
    "archived",
    NEEDS_REVISION,
    FAILED,
    ON_HOLD,
}

CATEGORY_ALIASES = {
    "ai": "artificial-intelligence",
    "artificial intelligence": "artificial-intelligence",
    "artificial-intelligence": "artificial-intelligence",
    "tech": "technology",
    "tech news": "technology",
    "technology": "technology",
    "world": "world",
    "business": "business",
    "science": "science",
    "health": "health",
    "sports": "sports",
    "entertainment": "entertainment",
    "politics": "politics",
    "general": "general",
}

EDITORIAL_STYLE_GUIDE = (
    "Grey Box editorial style: original reporting and synthesis only; attribute every sourced fact; "
    "separate reported facts from analysis; clear, plain English; no fabricated quotes, statistics or "
    "links; no copied paragraphs; no sensational or misleading headlines; explain technical concepts; "
    "use short sections with descriptive headings; include source references."
)


def _normalize_category(value: str | None) -> str:
    cleaned = re.sub(r"\s+", " ", (value or "general").strip().lower())
    if cleaned in CATEGORY_ALIASES:
        return CATEGORY_ALIASES[cleaned]
    slug = re.sub(r"[^a-z0-9]+", "-", cleaned).strip("-")
    return CATEGORY_ALIASES.get(slug, slug or "general")


def _slugify(value: str, fallback: str = "article") -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (value or "").lower()).strip("-")
    slug = re.sub(r"-{2,}", "-", slug)
    return (slug[:120].strip("-") or fallback)


async def _unique_slug(
    session: AsyncSession, base_slug: str, *, exclude_article_id: UUID | None = None
) -> str:
    base = _slugify(base_slug)
    candidate = base
    counter = 2
    while True:
        statement = select(Article.id).where(Article.slug == candidate)
        if exclude_article_id is not None:
            statement = statement.where(Article.id != exclude_article_id)
        existing = await session.scalar(statement.limit(1))
        if existing is None:
            return candidate
        suffix = f"-{counter}"
        candidate = f"{base[: 120 - len(suffix)].rstrip('-')}{suffix}"
        counter += 1
        if counter > 25:
            return f"{base[:110].rstrip('-')}-{uuid4().hex[:6]}"


async def _latest_article(session: AsyncSession, story_id: UUID) -> Article | None:
    result = await session.execute(
        select(Article)
        .where(Article.story_id == story_id)
        .order_by(Article.created_at.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


async def _ensure_stage_state(story_id: UUID, stage: str) -> bool:
    target_state = STAGE_STATES[stage]
    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        if story is None:
            return False

        if story.status in {
            "pending_approval",
            "approved",
            "published",
            "rejected",
            "archived",
        }:
            return False

        try:
            if story.status != target_state:
                if stage == "fact_check" and story.status in {
                    NEEDS_REVISION,
                    FAILED,
                    ON_HOLD,
                }:
                    await transition_story(
                        session,
                        story,
                        "researching",
                        actor_type="workflow",
                        reason="Resuming fact-check stage",
                        metadata={"stage": stage},
                    )
                elif target_state == WRITING and story.status == "researching":
                    await transition_story(
                        session,
                        story,
                        "fact_checking",
                        actor_type="workflow",
                        reason="Routing to writing stage",
                        metadata={"stage": stage},
                    )
                if story.status != target_state:
                    await transition_story(
                        session,
                        story,
                        target_state,
                        actor_type="workflow",
                        reason=f"Starting {stage} stage",
                        metadata={"stage": stage},
                    )
        except WorkflowTransitionError as exc:
            logger.error("Cannot enter stage %s for story %s: %s", stage, story_id, exc)
            await session.rollback()
            return False

        metadata = dict(story.metadata_json or {})
        metadata["resume_stage"] = stage
        metadata.pop("queued_at", None)
        metadata.pop("last_error", None)
        metadata.pop("hold_reason", None)
        metadata["sensitive_topics"] = story_service._detect_sensitive(
            f"{story.headline} {story.description or ''}"
        )
        if stage == "research":
            metadata["revision_stage"] = "research"
        story.metadata_json = metadata
        await session.commit()
        return True


async def _pause_story(story_id: UUID, stage: str, reason: str) -> None:
    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        if story is None:
            return
        if story.status != ON_HOLD:
            try:
                await transition_story(
                    session,
                    story,
                    ON_HOLD,
                    actor_type="workflow",
                    reason=reason[:1000],
                    metadata={"stage": stage, "error": reason[:2000]},
                )
            except WorkflowTransitionError as exc:
                logger.error("Could not place story %s on hold: %s", story_id, exc)
                await session.rollback()
                return
        metadata = dict(story.metadata_json or {})
        metadata["resume_stage"] = stage
        metadata["last_error"] = reason[:2000]
        metadata["hold_reason"] = reason[:2000]
        story.metadata_json = metadata
        await session.commit()


async def _fail_story(story_id: UUID, stage: str, reason: str) -> None:
    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        if story is None:
            return
        if story.status != FAILED:
            try:
                await transition_story(
                    session,
                    story,
                    FAILED,
                    actor_type="workflow",
                    reason=reason[:1000],
                    metadata={"stage": stage, "error": reason[:2000]},
                )
            except WorkflowTransitionError as exc:
                logger.error("Could not mark story %s failed: %s", story_id, exc)
                await session.rollback()
                return
        metadata = dict(story.metadata_json or {})
        metadata["resume_stage"] = stage
        metadata["last_error"] = reason[:2000]
        story.metadata_json = metadata
        await session.commit()


async def _mark_hold_or_fail(story_id: UUID, stage: str, exc: Exception) -> dict:
    if isinstance(exc, (AgentControlError, BudgetExceededError, ConcurrencyLimitError)):
        await _pause_story(story_id, stage, str(exc))
        return {"story_id": str(story_id), "status": ON_HOLD, "stage": stage, "reason": str(exc)}
    await _fail_story(story_id, stage, str(exc))
    return {"story_id": str(story_id), "status": FAILED, "stage": stage, "error": str(exc)}


async def _load_agent_inputs(story_id: UUID) -> dict:
    async with AsyncSessionLocal() as session:
        story, raw_items = await story_service.load_story_and_sources(session, story_id)
        if story is None:
            return {}
        research_row = await evidence_service.get_research_report_for_story(session, story_id)
        fact_row = await evidence_service.get_latest_fact_check(session, story_id)
        article = await _latest_article(session, story_id)
        return {
            "story": story,
            "raw_items": raw_items,
            "research_row": research_row,
            "fact_row": fact_row,
            "article": article,
        }


def _story_payload(story: Story, raw_items: list[RawNewsItem]) -> dict[str, Any]:
    return {
        "story_id": str(story.id),
        "headline": story.headline,
        "description": story.description,
        "category": story.category,
        "status": story.status,
        "metadata": story.metadata_json or {},
        "news_items": [
            {
                "title": item.title,
                "url": item.url,
                "summary": (item.summary or "")[:1000],
                "category": item.category,
                "published_at": item.published_at.isoformat() if item.published_at else None,
            }
            for item in raw_items
        ],
    }


async def run_research_stage(story_id: UUID) -> dict:
    data = await _load_agent_inputs(story_id)
    if not data:
        return {"story_id": str(story_id), "status": "not_found"}

    story: Story = data["story"]
    raw_items: list[RawNewsItem] = data["raw_items"]
    metadata = dict(story.metadata_json or {})
    revision_feedback = metadata.get("revision_feedback")

    payload = _story_payload(story, raw_items)
    if revision_feedback:
        payload["revision_feedback"] = revision_feedback
    input_text = (
        "Investigate this news story and produce evidence-backed research. "
        "Use the tools to search for primary sources and independent reporting, "
        "read the actual pages, and record only URLs you actually accessed or that were provided. "
        "If the evidence is insufficient, say so honestly.\n\n"
        + json.dumps(payload, ensure_ascii=False, indent=2, default=str)
    )

    limits = await _runtime_limits()

    async def attempt(_attempt_index: int):
        toolset = ResearchToolset(
            story_id=story_id,
            max_sources=limits["max_research_sources"],
            max_search_calls=max(4, limits["max_research_sources"]),
        )
        return await agent_service.execute_agent(
            agent_name="researcher",
            role="News Researcher",
            task_type="research",
            story_id=story_id,
            input_data=payload,
            input_text=input_text,
            output_type=ResearchReport,
            agent_factory=build_researcher_agent,
            tools=toolset.build_tools(),
            max_turns=20,
        )

    try:
        result = await run_with_retries(
            attempt,
            max_retries=limits["max_agent_retries"],
        )
    except Exception as exc:
        return await _mark_hold_or_fail(story_id, "research", exc)

    report: ResearchReport = result.output
    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        if story is None:
            return {"story_id": str(story_id), "status": "not_found"}
        validated_report = await evidence_service.save_research_report(
            session,
            story=story,
            agent_run_id=result.run_id,
            report=report,
        )
        metadata = dict(story.metadata_json or {})
        metadata["research_agent_run_id"] = str(result.run_id)
        metadata["research_summary"] = validated_report.summary[:1000]
        if not validated_report.key_facts:
            await transition_story(
                session,
                story,
                NEEDS_REVISION,
                actor_type="workflow",
                reason="Research produced no validated evidence-backed facts",
                metadata={"stage": "research", "agent_run_id": str(result.run_id)},
            )
            metadata["resume_stage"] = "research"
            metadata["revision_stage"] = "research"
            metadata["revision_feedback"] = (
                "Research returned no usable evidence-backed facts. Search for primary "
                "sources and independent reporting, read permitted pages, and cite only "
                "evidence actually accessed."
            )
            metadata["last_error"] = "No validated evidence-backed facts were produced"
            story.metadata_json = metadata
            await session.commit()
            return {
                "story_id": str(story_id),
                "status": NEEDS_REVISION,
                "stage": "research",
                "reason": "no_validated_evidence",
            }

        await transition_story(
            session,
            story,
            "fact_checking",
            actor_type="workflow",
            reason="Research report ready for fact-checking",
            metadata={"stage": "fact_check", "agent_run_id": str(result.run_id)},
        )
        metadata["resume_stage"] = "fact_check"
        metadata["revision_stage"] = "fact_check"
        story.metadata_json = metadata
        await session.commit()

    return {"story_id": str(story_id), "status": "ok"}


async def run_fact_check_stage(story_id: UUID) -> dict:
    data = await _load_agent_inputs(story_id)
    if not data:
        return {"story_id": str(story_id), "status": "not_found"}

    story: Story = data["story"]
    raw_items: list[RawNewsItem] = data["raw_items"]
    research_row: ResearchReportRow | None = data["research_row"]
    if research_row is None:
        await _pause_story(story_id, "fact_check", "Research report is missing")
        return {"story_id": str(story_id), "status": ON_HOLD, "reason": "missing_research"}

    payload = {
        "story": _story_payload(story, raw_items),
        "research_report": research_row.findings,
    }
    input_text = (
        "Challenge this research report. Identify every important claim, verify it against "
        "the cited evidence using the tools where needed, and flag unsupported or contradictory "
        "claims. Do not verify a claim merely because another agent asserted it. Return only "
        "a FactCheckReport.\n\n"
        + json.dumps(payload, ensure_ascii=False, indent=2, default=str)
    )

    limits = await _runtime_limits()

    async def attempt(_attempt_index: int):
        toolset = ResearchToolset(
            story_id=story_id,
            max_sources=min(2, limits["max_research_sources"]),
            max_search_calls=2,
        )
        return await agent_service.execute_agent(
            agent_name="fact_checker",
            role="Fact Checker",
            task_type="fact_check",
            story_id=story_id,
            input_data=payload,
            input_text=input_text,
            output_type=FactCheckReport,
            agent_factory=build_fact_checker_agent,
            tools=toolset.build_tools(),
            max_turns=12,
        )

    try:
        result = await run_with_retries(
            attempt,
            max_retries=limits["max_agent_retries"],
        )
    except Exception as exc:
        return await _mark_hold_or_fail(story_id, "fact_check", exc)

    report: FactCheckReport = result.output
    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        if story is None:
            return {"story_id": str(story_id), "status": "not_found"}
        await evidence_service.apply_fact_check_report(
            session,
            story=story,
            agent_run_id=result.run_id,
            report=report,
        )
        metadata = dict(story.metadata_json or {})
        metadata["fact_check_agent_run_id"] = str(result.run_id)
        metadata["fact_check_decision"] = report.decision

        if report.decision != "verified":
            await transition_story(
                session,
                story,
                NEEDS_REVISION,
                actor_type="workflow",
                reason=f"Fact-checking did not verify the research ({report.decision})",
                metadata={
                    "stage": "fact_check",
                    "agent_run_id": str(result.run_id),
                    "decision": report.decision,
                },
            )
            feedback_parts = list(report.recommendations)
            feedback_parts.extend(report.unsupported_claims)
            metadata["resume_stage"] = "research"
            metadata["revision_stage"] = "research"
            metadata["revision_feedback"] = (
                f"Fact-checker decision: {report.decision}. "
                + " ".join(feedback_parts[:8])
            ).strip()
            metadata["fact_check_recommendations"] = report.recommendations
            metadata["last_error"] = f"Fact check decision: {report.decision}"
            story.metadata_json = metadata
            await session.commit()
            return {
                "story_id": str(story_id),
                "status": NEEDS_REVISION,
                "stage": "fact_check",
                "decision": report.decision,
            }

        await transition_story(
            session,
            story,
            "writing",
            actor_type="workflow",
            reason="Fact-check verified; ready for writing",
            metadata={"stage": "writing", "agent_run_id": str(result.run_id)},
        )
        metadata["resume_stage"] = "writing"
        metadata["revision_stage"] = "writing"
        story.metadata_json = metadata
        await session.commit()

    return {"story_id": str(story_id), "status": "ok"}


async def run_writing_stage(story_id: UUID) -> dict:
    data = await _load_agent_inputs(story_id)
    if not data:
        return {"story_id": str(story_id), "status": "not_found"}

    story: Story = data["story"]
    raw_items: list[RawNewsItem] = data["raw_items"]
    research_row: ResearchReportRow | None = data["research_row"]
    fact_row: FactCheckReportRow | None = data["fact_row"]
    metadata = dict(story.metadata_json or {})

    if research_row is None or fact_row is None:
        await _pause_story(story_id, "writing", "Research or fact-check record is missing")
        return {"story_id": str(story_id), "status": ON_HOLD, "reason": "missing_prerequisites"}

    source_references = [
        {
            "title": item.title,
            "url": item.url,
            "summary": (item.summary or "")[:500],
            "published_at": item.published_at.isoformat() if item.published_at else None,
        }
        for item in raw_items
    ]
    for source in (research_row.findings or {}).get("sources", []) or []:
        if isinstance(source, dict) and source.get("url"):
            source_references.append(
                {
                    "title": source.get("title") or "",
                    "url": source.get("url"),
                    "publisher": source.get("publisher"),
                    "published_at": source.get("published_at"),
                    "source_type": source.get("source_type"),
                }
            )

    payload = {
        "story": _story_payload(story, raw_items),
        "research_report": research_row.findings,
        "fact_check_report": fact_row.report,
        "source_references": source_references,
        "category": _normalize_category(story.category),
        "target_audience": "English-speaking readers interested in technology and international news",
        "editorial_style_guide": EDITORIAL_STYLE_GUIDE,
        "revision_feedback": metadata.get("revision_feedback"),
        "previous_qa_issues": metadata.get("qa_issues", []),
    }
    input_text = (
        "Write an original English-language news article from the verified research and "
        "fact-check results. Use only supported information, follow the fact-checking "
        "restrictions, clearly separate reported facts from analysis, include source "
        "references, and return only the required ArticleDraft.\n\n"
        + json.dumps(payload, ensure_ascii=False, indent=2, default=str)
    )

    async def attempt(_attempt_index: int):
        return await agent_service.execute_agent(
            agent_name="journalist",
            role="Journalist / Writer",
            task_type="writing",
            story_id=story_id,
            input_data={
                "story_id": str(story_id),
                "research_report": research_row.findings,
                "fact_check_report": fact_row.report,
                "revision_feedback": metadata.get("revision_feedback"),
                "previous_qa_issues": metadata.get("qa_issues", []),
            },
            input_text=input_text,
            output_type=ArticleDraft,
            agent_factory=build_journalist_agent,
            max_turns=4,
        )

    try:
        result = await run_with_retries(
            attempt,
            max_retries=(await _runtime_limits())["max_agent_retries"],
        )
    except Exception as exc:
        return await _mark_hold_or_fail(story_id, "writing", exc)

    draft: ArticleDraft = result.output
    if not draft.content.sections or not any(
        paragraph.strip()
        for section in draft.content.sections
        for paragraph in section.paragraphs
    ):
        error = AgentExecutionError("Journalist returned an empty article body")
        return await _mark_hold_or_fail(story_id, "writing", error)

    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        if story is None:
            return {"story_id": str(story_id), "status": "not_found"}

        article = await _latest_article(session, story_id)
        category = _normalize_category(draft.category or story.category)
        title = (draft.title or "").strip()[:300]
        summary = (draft.summary or "").strip()
        content_json = draft.content.model_dump(mode="json")
        seo_title = (draft.seo_title or title)[:300]
        seo_description = (draft.seo_description or summary)[:500]

        if article is None:
            article = Article(
                story_id=story_id,
                title=title or story.headline,
                slug=_slugify(draft.slug or title or story.headline),
                summary=summary or None,
                content=content_json,
                category=category,
                status="writing",
                seo_title=seo_title,
                seo_description=seo_description,
                seo_metadata={"draft_tags": draft.tags},
                source_urls=list(draft.source_urls),
            )
            session.add(article)
            await session.flush()
        else:
            article.title = title or article.title
            article.summary = summary or article.summary
            article.content = content_json
            article.category = category
            article.status = "writing"
            article.seo_title = seo_title
            article.seo_description = seo_description
            article.seo_metadata = {
                **(article.seo_metadata or {}),
                "draft_tags": draft.tags,
            }
            article.source_urls = list(draft.source_urls)

        article.slug = await _unique_slug(
            session,
            draft.slug or title or story.headline or "article",
            exclude_article_id=article.id,
        )

        revision_number = (
            await session.scalar(
                select(func.coalesce(func.max(ArticleRevision.revision_number), 0)).where(
                    ArticleRevision.article_id == article.id
                )
            )
            or 0
        ) + 1
        change_reason = (
            metadata.get("revision_feedback")
            or ("Initial draft" if revision_number == 1 else "Revised draft")
        )
        session.add(
            ArticleRevision(
                article_id=article.id,
                revision_number=int(revision_number),
                title=article.title,
                content={
                    "sections": content_json.get("sections", []),
                    "summary": article.summary,
                    "seo_title": article.seo_title,
                    "seo_description": article.seo_description,
                    "source_urls": article.source_urls,
                    "model": result.model_name,
                },
                change_reason=str(change_reason)[:2000],
            )
        )

        existing_source_ids = set(
            (
                await session.execute(
                    select(ArticleSource.raw_news_item_id).where(
                        ArticleSource.article_id == article.id
                    )
                )
            )
            .scalars()
            .all()
        )
        for item in raw_items:
            if item.id not in existing_source_ids:
                session.add(
                    ArticleSource(
                        article_id=article.id,
                        raw_news_item_id=item.id,
                        citation_note="Original news source",
                    )
                )

        metadata = dict(story.metadata_json or {})
        metadata["article_id"] = str(article.id)
        metadata["writing_agent_run_id"] = str(result.run_id)
        metadata["revision_stage"] = "qa_review"
        metadata["resume_stage"] = "qa_review"
        metadata["qa_passed"] = False
        metadata.pop("revision_feedback", None)
        metadata.pop("qa_issues", None)
        story.category = category
        story.metadata_json = metadata

        await transition_story(
            session,
            story,
            QA_REVIEW,
            actor_type="workflow",
            reason="Article draft ready for editorial QA",
            article=article,
            metadata={"stage": "qa_review", "agent_run_id": str(result.run_id)},
        )
        await session.commit()

    return {"story_id": str(story_id), "status": "ok"}


async def run_qa_stage(story_id: UUID) -> dict:
    data = await _load_agent_inputs(story_id)
    if not data:
        return {"story_id": str(story_id), "status": "not_found"}

    story: Story = data["story"]
    raw_items: list[RawNewsItem] = data["raw_items"]
    research_row: ResearchReportRow | None = data["research_row"]
    fact_row: FactCheckReportRow | None = data["fact_row"]
    article: Article | None = data["article"]

    if article is None or research_row is None or fact_row is None:
        await _pause_story(story_id, "qa_review", "Draft, research or fact-check record is missing")
        return {"story_id": str(story_id), "status": ON_HOLD, "reason": "missing_prerequisites"}

    payload = {
        "story": _story_payload(story, raw_items),
        "article_draft": {
            "title": article.title,
            "slug": article.slug,
            "summary": article.summary,
            "category": article.category,
            "content": article.content,
            "seo_title": article.seo_title,
            "seo_description": article.seo_description,
            "source_urls": article.source_urls,
            "seo_metadata": article.seo_metadata,
        },
        "research_report": research_row.findings,
        "fact_check_report": fact_row.report,
    }
    input_text = (
        "Review the complete article draft against the research and fact-check records. "
        "Identify exact issues and revision instructions, check all required criteria, and "
        "return only a QAReport. Remember that AI approval is not publication authorization.\n\n"
        + json.dumps(payload, ensure_ascii=False, indent=2, default=str)
    )

    async def attempt(_attempt_index: int):
        return await agent_service.execute_agent(
            agent_name="editorial_qa",
            role="Editorial QA Reviewer",
            task_type="editorial_qa",
            story_id=story_id,
            input_data={
                "story_id": str(story_id),
                "article_id": str(article.id),
                "title": article.title,
                "research_report": research_row.findings,
                "fact_check_report": fact_row.report,
            },
            input_text=input_text,
            output_type=QAReport,
            agent_factory=build_editorial_qa_agent,
            max_turns=4,
        )

    try:
        result = await run_with_retries(
            attempt,
            max_retries=(await _runtime_limits())["max_agent_retries"],
        )
    except Exception as exc:
        return await _mark_hold_or_fail(story_id, "qa_review", exc)

    report: QAReport = result.output
    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        article = await _latest_article(session, story_id)
        if story is None or article is None:
            return {"story_id": str(story_id), "status": "not_found"}

        session.add(
            EditorialReview(
                article_id=article.id,
                story_id=story_id,
                agent_run_id=result.run_id,
                review_type="editorial_qa",
                decision=report.decision,
                score=report.score,
                report=report.model_dump(mode="json"),
                requires_human_review=report.requires_human_review,
            )
        )

        metadata = dict(story.metadata_json or {})
        metadata["qa_agent_run_id"] = str(result.run_id)
        metadata["last_qa_score"] = report.score

        if report.decision != "approved_for_human_review":
            await transition_story(
                session,
                story,
                NEEDS_REVISION,
                actor_type="workflow",
                reason=f"Editorial QA requested revision ({report.decision})",
                article=article,
                metadata={
                    "stage": "qa_review",
                    "agent_run_id": str(result.run_id),
                    "decision": report.decision,
                    "score": report.score,
                },
            )
            metadata["resume_stage"] = "writing"
            metadata["revision_stage"] = "writing"
            metadata["qa_passed"] = False
            metadata["qa_issues"] = report.issues + report.revision_instructions
            metadata["revision_feedback"] = (
                "Editorial QA requested revisions: "
                + " ".join((report.issues + report.revision_instructions)[:10])
            ).strip()
            metadata["last_error"] = f"QA decision: {report.decision}"
            story.metadata_json = metadata
            await session.commit()
            return {
                "story_id": str(story_id),
                "status": NEEDS_REVISION,
                "stage": "qa_review",
                "decision": report.decision,
            }

        metadata["resume_stage"] = "seo"
        metadata["qa_passed"] = True
        metadata["revision_stage"] = "seo"
        story.metadata_json = metadata
        await session.commit()

    return {"story_id": str(story_id), "status": "ok"}


async def run_seo_stage(story_id: UUID) -> dict:
    data = await _load_agent_inputs(story_id)
    if not data:
        return {"story_id": str(story_id), "status": "not_found"}

    story: Story = data["story"]
    article: Article | None = data["article"]
    research_row: ResearchReportRow | None = data["research_row"]

    if article is None:
        await _pause_story(story_id, "seo", "Article is missing for SEO stage")
        return {"story_id": str(story_id), "status": ON_HOLD, "reason": "missing_article"}

    payload = {
        "title": article.title,
        "slug": article.slug,
        "summary": article.summary,
        "category": article.category,
        "content": article.content,
        "existing_tags": (article.seo_metadata or {}).get("draft_tags", []),
        "topic_summary": (research_row.findings or {}).get("summary") if research_row else None,
        "site": "Grey Box Media",
    }
    input_text = (
        "Prepare SEO and discoverability metadata for this article without changing its "
        "factual claims. Produce a non-clickbait SEO title, description, readable slug, tags, "
        "category, social sharing description, search intent and optional internal links. "
        "Return only the SEOResult.\n\n"
        + json.dumps(payload, ensure_ascii=False, indent=2, default=str)
    )

    async def attempt(_attempt_index: int):
        return await agent_service.execute_agent(
            agent_name="seo",
            role="SEO and Editorial Metadata Specialist",
            task_type="seo",
            story_id=story_id,
            input_data={
                "story_id": str(story_id),
                "article_id": str(article.id),
                "title": article.title,
                "slug": article.slug,
                "summary": article.summary,
                "category": article.category,
            },
            input_text=input_text,
            output_type=SEOResult,
            agent_factory=build_seo_agent,
            max_turns=4,
        )

    try:
        result = await run_with_retries(
            attempt,
            max_retries=(await _runtime_limits())["max_agent_retries"],
        )
    except Exception as exc:
        return await _mark_hold_or_fail(story_id, "seo", exc)

    seo: SEOResult = result.output
    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        article = await _latest_article(session, story_id)
        if story is None or article is None:
            return {"story_id": str(story_id), "status": "not_found"}

        article.seo_title = (seo.seo_title or article.seo_title or article.title)[:300]
        article.seo_description = (
            seo.seo_description or article.seo_description or article.summary or ""
        )[:500]
        if seo.slug:
            article.slug = await _unique_slug(
                session, seo.slug, exclude_article_id=article.id
            )
        if seo.category:
            category = _normalize_category(seo.category)
            article.category = category
            story.category = category

        article.seo_metadata = {
            **(article.seo_metadata or {}),
            "tags": seo.tags,
            "category": _normalize_category(seo.category or article.category),
            "social_description": seo.social_description,
            "search_intent": seo.search_intent,
            "internal_links": seo.internal_links,
            "schema_type": seo.schema_type,
            "seo_slug": seo.slug,
            "seo_agent_run_id": str(result.run_id),
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }

        if not article.featured_image_url:
            try:
                await image_service.ensure_cover_image(session, article)
            except Exception as exc:
                logger.warning(
                    "Cover image enrichment failed for article %s: %s",
                    article.id,
                    exc,
                )

        metadata = dict(story.metadata_json or {})
        metadata["seo_agent_run_id"] = str(result.run_id)
        metadata["resume_stage"] = "editor_in_chief"
        metadata["revision_stage"] = "editor_in_chief"
        story.metadata_json = metadata
        await session.commit()

    return {"story_id": str(story_id), "status": "ok"}


async def run_editor_in_chief_stage(story_id: UUID) -> dict:
    data = await _load_agent_inputs(story_id)
    if not data:
        return {"story_id": str(story_id), "status": "not_found"}

    story: Story = data["story"]
    raw_items: list[RawNewsItem] = data["raw_items"]
    research_row: ResearchReportRow | None = data["research_row"]
    fact_row: FactCheckReportRow | None = data["fact_row"]
    article: Article | None = data["article"]

    if article is None or research_row is None or fact_row is None:
        await _pause_story(
            story_id, "editor_in_chief", "Article or specialist records are missing"
        )
        return {"story_id": str(story_id), "status": ON_HOLD, "reason": "missing_prerequisites"}

    async with AsyncSessionLocal() as session:
        reviews = (
            (
                await session.execute(
                    select(EditorialReview)
                    .where(
                        EditorialReview.story_id == story_id,
                        EditorialReview.review_type == "editorial_qa",
                    )
                    .order_by(EditorialReview.created_at.desc())
                    .limit(1)
                )
            )
            .scalars()
            .all()
        )
        review_payload = [
            {
                "review_type": review.review_type,
                "decision": review.decision,
                "score": review.score,
                "report": review.report,
                "created_at": review.created_at.isoformat() if review.created_at else None,
            }
            for review in reviews
        ]

    payload = {
        "story": _story_payload(story, raw_items),
        "research_summary": {
            "topic": (research_row.findings or {}).get("topic"),
            "summary": (research_row.findings or {}).get("summary"),
            "key_facts_count": len((research_row.findings or {}).get("key_facts", [])),
            "unverified_claims": (research_row.findings or {}).get("unverified_claims", []),
            "missing_information": (research_row.findings or {}).get("missing_information", []),
        },
        "fact_check": {
            "decision": fact_row.decision,
            "risk_level": fact_row.risk_level,
            "report": fact_row.report,
        },
        "article": {
            "id": str(article.id),
            "title": article.title,
            "slug": article.slug,
            "summary": article.summary,
            "category": article.category,
            "content": article.content,
            "seo_title": article.seo_title,
            "seo_description": article.seo_description,
            "seo_metadata": article.seo_metadata,
        },
        "specialist_reviews": review_payload,
        "human_approval_required": True,
        "workflow_permissions": (
            "You may only recommend approve_for_human_review or needs_revision. "
            "You cannot approve, reject, publish, bypass fact-checking, or override human approval."
        ),
    }
    input_text = (
        "Review the complete specialist package as Editor-in-Chief. Identify conflicting "
        "findings and decide whether this package is ready for human approval or needs "
        "revision. You cannot publish or approve the article. Return only the "
        "EditorInChiefReport.\n\n"
        + json.dumps(payload, ensure_ascii=False, indent=2, default=str)
    )

    async def attempt(_attempt_index: int):
        return await agent_service.execute_agent(
            agent_name="editor_in_chief",
            role="Editor-in-Chief / Orchestrator",
            task_type="editor_in_chief",
            story_id=story_id,
            input_data={
                "story_id": str(story_id),
                "article_id": str(article.id),
                "fact_check_decision": fact_row.decision,
                "specialist_reviews": review_payload,
            },
            input_text=input_text,
            output_type=EditorInChiefReport,
            agent_factory=build_editor_in_chief_agent,
            max_turns=4,
        )

    try:
        result = await run_with_retries(
            attempt,
            max_retries=(await _runtime_limits())["max_agent_retries"],
        )
    except Exception as exc:
        return await _mark_hold_or_fail(story_id, "editor_in_chief", exc)

    report: EditorInChiefReport = result.output
    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        article = await _latest_article(session, story_id)
        if story is None or article is None:
            return {"story_id": str(story_id), "status": "not_found"}

        session.add(
            EditorialReview(
                article_id=article.id,
                story_id=story_id,
                agent_run_id=result.run_id,
                review_type="editor_in_chief",
                decision=report.decision,
                score=None,
                report=report.model_dump(mode="json"),
                requires_human_review=True,
            )
        )

        metadata = dict(story.metadata_json or {})
        metadata["editor_in_chief_agent_run_id"] = str(result.run_id)

        if report.decision != "approve_for_human_review":
            await transition_story(
                session,
                story,
                NEEDS_REVISION,
                actor_type="workflow",
                reason="Editor-in-Chief requested revision before human approval",
                article=article,
                metadata={
                    "stage": "editor_in_chief",
                    "agent_run_id": str(result.run_id),
                    "decision": report.decision,
                },
            )
            metadata["resume_stage"] = "writing"
            metadata["revision_stage"] = "writing"
            metadata["qa_passed"] = False
            metadata["qa_issues"] = report.conflicting_findings + report.revision_instructions
            metadata["revision_feedback"] = (
                "Editor-in-Chief requested revisions: "
                + " ".join(
                    [
                        report.rationale,
                        *report.conflicting_findings,
                        *report.revision_instructions,
                    ][:10]
                )
            ).strip()
            metadata["last_error"] = "Editor-in-Chief requested revision"
            story.metadata_json = metadata
            await session.commit()
            return {
                "story_id": str(story_id),
                "status": NEEDS_REVISION,
                "stage": "editor_in_chief",
                "decision": report.decision,
            }

        await transition_story(
            session,
            story,
            PENDING_APPROVAL,
            actor_type="workflow",
            reason="Editorial pipeline complete; awaiting mandatory human approval",
            article=article,
            metadata={
                "stage": "pending_approval",
                "agent_run_id": str(result.run_id),
                "sensitive_topics": metadata.get("sensitive_topics", []),
            },
        )
        metadata["resume_stage"] = "pending_approval"
        metadata["revision_stage"] = "pending_approval"
        metadata["pending_approval_since"] = datetime.now(timezone.utc).isoformat()
        metadata["qa_passed"] = True
        story.metadata_json = metadata
        await session.commit()

    return {"story_id": str(story_id), "status": "ok"}


STAGE_FUNCTIONS = {
    "research": run_research_stage,
    "fact_check": run_fact_check_stage,
    "writing": run_writing_stage,
    "qa_review": run_qa_stage,
    "seo": run_seo_stage,
    "editor_in_chief": run_editor_in_chief_stage,
}


async def run_story_pipeline(story_id: UUID | str) -> dict:
    if not isinstance(story_id, UUID):
        story_id = UUID(str(story_id))

    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        if story is None:
            return {"story_id": str(story_id), "status": "not_found"}

        status = story.status
        metadata = dict(story.metadata_json or {})
        if status in STOP_STATUSES and status != PENDING_APPROVAL:
            if status in {"approved", "published", "rejected", "archived"}:
                return {"story_id": str(story_id), "status": status, "skipped": True}
        if status == PENDING_APPROVAL:
            return {"story_id": str(story_id), "status": status, "skipped": True}

        resume_stage = (
            metadata.get("resume_stage")
            or metadata.get("revision_stage")
            or STATUS_DEFAULT_STAGE.get(status)
        )
        if status == "discovered" or not resume_stage:
            resume_stage = "research"
        if resume_stage not in STAGES:
            resume_stage = "writing" if metadata.get("article_id") else "research"

    start_index = STAGES.index(resume_stage)
    logger.info("Running editorial pipeline for story %s from stage %s", story_id, resume_stage)

    for stage in STAGES[start_index:]:
        ready = await _ensure_stage_state(story_id, stage)
        if not ready:
            async with AsyncSessionLocal() as session:
                story = await session.get(Story, story_id)
                return {
                    "story_id": str(story_id),
                    "status": story.status if story is not None else "not_found",
                    "stage": stage,
                    "halted": True,
                }

        result = await STAGE_FUNCTIONS[stage](story_id)
        if result.get("status") not in {None, "ok"}:
            return result
        if result.get("status") == "not_found":
            return result

    async with AsyncSessionLocal() as session:
        story = await session.get(Story, story_id)
        return {
            "story_id": str(story_id),
            "status": story.status if story is not None else "not_found",
        }
