import uuid

from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

def uuid_pk():
    return mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )

def created_at_column():
    return mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

def updated_at_column():
    return mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

# --------------------------------------------------
# 1. NEWS SOURCES
# --------------------------------------------------

class Source(Base):
    __tablename__ = "sources"

    id: Mapped[uuid.UUID] = uuid_pk()

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    base_url: Mapped[str] = mapped_column(String(1000), nullable=False)

    feed_url: Mapped[str | None] = mapped_column(String(1000))
    source_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="rss",
    )

    language: Mapped[str] = mapped_column(
        String(10),
        nullable=False,
        default="en",
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
    )

    reliability_score: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=50,
        server_default="50",
    )

    last_status: Mapped[str | None] = mapped_column(String(30))

    last_error: Mapped[str | None] = mapped_column(Text)

    last_fetched_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "source_type IN ('rss', 'api', 'website', 'official')",
            name="ck_sources_type",
        ),
        CheckConstraint(
            "reliability_score BETWEEN 0 AND 100",
            name="ck_sources_reliability",
        ),
        Index("ix_sources_active", "is_active"),
    )

# --------------------------------------------------
# 2. RAW NEWS ITEMS
# --------------------------------------------------

class RawNewsItem(Base):
    __tablename__ = "raw_news_items"

    id: Mapped[uuid.UUID] = uuid_pk()

    source_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sources.id", ondelete="RESTRICT"),
        nullable=False,
    )

    external_id: Mapped[str | None] = mapped_column(String(500))

    title: Mapped[str] = mapped_column(String(1000), nullable=False)
    url: Mapped[str] = mapped_column(String(2000), nullable=False)

    canonical_url: Mapped[str] = mapped_column(
        String(2000),
        nullable=False,
        unique=True,
    )

    summary: Mapped[str | None] = mapped_column(Text)
    content: Mapped[str | None] = mapped_column(Text)

    category: Mapped[str | None] = mapped_column(String(100))

    author: Mapped[str | None] = mapped_column(String(300))

    published_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    fetched_at: Mapped[datetime] = created_at_column()

    content_hash: Mapped[str | None] = mapped_column(String(128))

    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
    )

    __table_args__ = (
        Index("ix_raw_news_published_at", "published_at"),
        Index("ix_raw_news_source_id", "source_id"),
        Index("ix_raw_news_content_hash", "content_hash"),
    )

# --------------------------------------------------
# 3. STORIES
# --------------------------------------------------

class Story(Base):
    __tablename__ = "stories"

    id: Mapped[uuid.UUID] = uuid_pk()

    headline: Mapped[str] = mapped_column(String(500), nullable=False)

    description: Mapped[str | None] = mapped_column(Text)

    category: Mapped[str | None] = mapped_column(String(100))

    status: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="discovered",
    )

    priority: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=3,
    )

    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )

    discovered_at: Mapped[datetime] = created_at_column()

    updated_at: Mapped[datetime] = updated_at_column()

    __table_args__ = (
        CheckConstraint(
            "priority BETWEEN 1 AND 5",
            name="ck_stories_priority",
        ),
        CheckConstraint(
            "status IN ('discovered', 'researching', "
            "'fact_checking', 'ready_for_writing', "
            "'writing', 'qa_review', 'pending_approval', "
            "'approved', 'scheduled', 'published', 'failed', "
            "'on_hold', 'needs_revision', 'rejected', 'archived')",
            name="ck_stories_status",
        ),
        Index("ix_stories_status", "status"),
        Index("ix_stories_priority", "priority"),
    )

# --------------------------------------------------
# 4. STORY SOURCES (MANY-TO-MANY)
# --------------------------------------------------

class StorySource(Base):
    __tablename__ = "story_sources"

    story_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("stories.id", ondelete="CASCADE"),
        primary_key=True,
    )

    raw_news_item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("raw_news_items.id", ondelete="CASCADE"),
        primary_key=True,
    )

    relevance_score: Mapped[int | None] = mapped_column(Integer)

    __table_args__ = (
        CheckConstraint(
            "relevance_score IS NULL OR "
            "(relevance_score BETWEEN 0 AND 100)",
            name="ck_story_sources_relevance",
        ),
    )

# --------------------------------------------------
# 5. AGENTS
# --------------------------------------------------

class Agent(Base):
    __tablename__ = "agents"

    id: Mapped[uuid.UUID] = uuid_pk()

    name: Mapped[str] = mapped_column(
        String(100),
        unique=True,
        nullable=False,
    )

    role: Mapped[str] = mapped_column(String(100), nullable=False)

    description: Mapped[str | None] = mapped_column(Text)

    provider: Mapped[str | None] = mapped_column(String(100))
    model: Mapped[str | None] = mapped_column(String(150))

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
    )

    created_at: Mapped[datetime] = created_at_column()

# --------------------------------------------------
# 6. AGENT RUNS
# --------------------------------------------------

class AgentRun(Base):
    __tablename__ = "agent_runs"

    id: Mapped[uuid.UUID] = uuid_pk()

    agent_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("agents.id", ondelete="RESTRICT"),
        nullable=False,
    )

    story_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("stories.id", ondelete="SET NULL")
    )

    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="queued",
    )

    task_type: Mapped[str] = mapped_column(String(100), nullable=False)

    input_data: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
    )

    output_data: Mapped[dict[str, Any] | None] = mapped_column(JSONB)

    error_message: Mapped[str | None] = mapped_column(Text)

    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    finished_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "status IN ('queued', 'running', 'completed', "
            "'failed', 'cancelled')",
            name="ck_agent_runs_status",
        ),
        Index("ix_agent_runs_status", "status"),
        Index("ix_agent_runs_agent_id", "agent_id"),
        Index("ix_agent_runs_created_at", "created_at"),
    )

# --------------------------------------------------
# 7. AGENT EVENTS
# --------------------------------------------------

class AgentEvent(Base):
    __tablename__ = "agent_events"

    id: Mapped[uuid.UUID] = uuid_pk()

    agent_run_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("agent_runs.id", ondelete="SET NULL")
    )

    event_type: Mapped[str] = mapped_column(String(100), nullable=False)

    message: Mapped[str] = mapped_column(Text, nullable=False)

    details: Mapped[dict[str, Any] | None] = mapped_column(JSONB)

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        Index("ix_agent_events_created_at", "created_at"),
        Index("ix_agent_events_run_id", "agent_run_id"),
    )

# --------------------------------------------------
# 8. RESEARCH REPORTS
# --------------------------------------------------

class ResearchReport(Base):
    __tablename__ = "research_reports"

    id: Mapped[uuid.UUID] = uuid_pk()

    story_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stories.id", ondelete="CASCADE"),
        nullable=False,
    )

    agent_run_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("agent_runs.id", ondelete="SET NULL")
    )

    findings: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
    )

    confidence_score: Mapped[int | None] = mapped_column(Integer)

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "confidence_score IS NULL OR "
            "(confidence_score BETWEEN 0 AND 100)",
            name="ck_research_confidence",
        ),
        Index("ix_research_story_id", "story_id"),
    )

# --------------------------------------------------
# 9. ARTICLES
# --------------------------------------------------

class Article(Base):
    __tablename__ = "articles"

    id: Mapped[uuid.UUID] = uuid_pk()

    story_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("stories.id", ondelete="SET NULL")
    )

    title: Mapped[str] = mapped_column(String(300), nullable=False)

    slug: Mapped[str] = mapped_column(
        String(350),
        unique=True,
        nullable=False,
    )

    summary: Mapped[str | None] = mapped_column(Text)

    content: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
    )

    category: Mapped[str | None] = mapped_column(String(100))

    status: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="draft",
    )

    seo_title: Mapped[str | None] = mapped_column(String(300))

    seo_description: Mapped[str | None] = mapped_column(String(500))

    seo_metadata: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )

    source_urls: Mapped[list[Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
        server_default=text("'[]'::jsonb"),
    )

    featured_image_url: Mapped[str | None] = mapped_column(String(2000))

    published_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    created_at: Mapped[datetime] = created_at_column()

    updated_at: Mapped[datetime] = updated_at_column()

    __table_args__ = (
        CheckConstraint(
            "status IN ('draft', 'discovered', 'researching', "
            "'fact_checking', 'ready_for_writing', 'writing', "
            "'qa_review', 'pending_approval', 'approved', "
            "'scheduled', 'published', 'rejected', "
            "'needs_revision', 'on_hold', 'failed', 'archived')",
            name="ck_articles_status",
        ),
        Index("ix_articles_status", "status"),
        Index("ix_articles_published_at", "published_at"),
        Index("ix_articles_created_at", "created_at"),
    )

# --------------------------------------------------
# 10. ARTICLE REVISIONS
# --------------------------------------------------

class ArticleRevision(Base):
    __tablename__ = "article_revisions"

    id: Mapped[uuid.UUID] = uuid_pk()

    article_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("articles.id", ondelete="CASCADE"),
        nullable=False,
    )

    revision_number: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    title: Mapped[str] = mapped_column(String(300), nullable=False)

    content: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
    )

    change_reason: Mapped[str | None] = mapped_column(Text)

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        UniqueConstraint(
            "article_id",
            "revision_number",
            name="uq_article_revision_number",
        ),
        Index("ix_article_revisions_article", "article_id"),
    )

# --------------------------------------------------
# 11. ARTICLE SOURCES
# --------------------------------------------------

class ArticleSource(Base):
    __tablename__ = "article_sources"

    article_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("articles.id", ondelete="CASCADE"),
        primary_key=True,
    )

    raw_news_item_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("raw_news_items.id", ondelete="RESTRICT"),
        primary_key=True,
    )

    citation_note: Mapped[str | None] = mapped_column(Text)

# --------------------------------------------------
# 12. LLM USAGE
# --------------------------------------------------

class LLMUsage(Base):
    __tablename__ = "llm_usage"

    id: Mapped[uuid.UUID] = uuid_pk()

    agent_run_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("agent_runs.id", ondelete="SET NULL")
    )

    provider: Mapped[str] = mapped_column(String(100), nullable=False)

    model: Mapped[str] = mapped_column(String(150), nullable=False)

    input_tokens: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )

    output_tokens: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )

    estimated_cost_usd: Mapped[float | None] = mapped_column()

    duration_ms: Mapped[int | None] = mapped_column(Integer)

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "input_tokens >= 0 AND output_tokens >= 0",
            name="ck_llm_usage_tokens",
        ),
        Index("ix_llm_usage_created_at", "created_at"),
        Index("ix_llm_usage_provider_model", "provider", "model"),
    )

# --------------------------------------------------
# 13. AUDIT LOGS
# --------------------------------------------------

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[uuid.UUID] = uuid_pk()

    actor_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
    )

    actor_id: Mapped[str | None] = mapped_column(String(100))

    action: Mapped[str] = mapped_column(String(150), nullable=False)

    entity_type: Mapped[str] = mapped_column(String(100), nullable=False)

    entity_id: Mapped[str | None] = mapped_column(String(100))

    details: Mapped[dict[str, Any] | None] = mapped_column(JSONB)

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        Index("ix_audit_logs_created_at", "created_at"),
        Index("ix_audit_logs_entity", "entity_type", "entity_id"),
    )

# --------------------------------------------------
# 14. INGESTION RUNS
# --------------------------------------------------

class IngestionRun(Base):
    __tablename__ = "ingestion_runs"

    id: Mapped[uuid.UUID] = uuid_pk()

    source_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("sources.id", ondelete="SET NULL")
    )

    task_id: Mapped[str | None] = mapped_column(String(100))

    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="running",
    )

    fetched_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )

    inserted_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )

    duplicate_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )

    error_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )

    error_message: Mapped[str | None] = mapped_column(Text)

    started_at: Mapped[datetime] = created_at_column()

    finished_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    __table_args__ = (
        CheckConstraint(
            "status IN ('running', 'completed', 'partial', 'failed')",
            name="ck_ingestion_runs_status",
        ),
        Index("ix_ingestion_runs_source", "source_id"),
        Index("ix_ingestion_runs_started", "started_at"),
        Index("ix_ingestion_runs_task", "task_id"),
    )


# --------------------------------------------------
# 15. STORY CLAIMS
# --------------------------------------------------

class StoryClaim(Base):
    __tablename__ = "story_claims"

    id: Mapped[uuid.UUID] = uuid_pk()

    story_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stories.id", ondelete="CASCADE"),
        nullable=False,
    )

    claim_text: Mapped[str] = mapped_column(Text, nullable=False)

    claim_type: Mapped[str | None] = mapped_column(String(50))

    status: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="unverified",
        server_default="unverified",
    )

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "status IN ('unverified', 'verified', 'unsupported', "
            "'contradicted', 'needs_revision', 'rejected')",
            name="ck_story_claims_status",
        ),
        Index("ix_story_claims_story_id", "story_id"),
        Index("ix_story_claims_status", "status"),
    )


# --------------------------------------------------
# 16. CLAIM EVIDENCE
# --------------------------------------------------

class ClaimEvidence(Base):
    __tablename__ = "claim_evidence"

    id: Mapped[uuid.UUID] = uuid_pk()

    claim_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("story_claims.id", ondelete="CASCADE"),
        nullable=False,
    )

    source_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("raw_news_items.id", ondelete="SET NULL")
    )

    source_url: Mapped[str] = mapped_column(Text, nullable=False)

    source_title: Mapped[str | None] = mapped_column(String(500))

    supporting_excerpt: Mapped[str | None] = mapped_column(Text)

    evidence_type: Mapped[str] = mapped_column(String(30), nullable=False)

    confidence_score: Mapped[int | None] = mapped_column(Integer)

    accessed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    __table_args__ = (
        CheckConstraint(
            "evidence_type IN ('supports', 'contradicts', "
            "'contextualizes', 'insufficient')",
            name="ck_claim_evidence_type",
        ),
        CheckConstraint(
            "confidence_score IS NULL OR "
            "(confidence_score BETWEEN 0 AND 100)",
            name="ck_claim_evidence_confidence",
        ),
        Index("ix_claim_evidence_claim_id", "claim_id"),
        Index("ix_claim_evidence_source_id", "source_id"),
    )


# --------------------------------------------------
# 17. FACT CHECK REPORTS
# --------------------------------------------------

class FactCheckReport(Base):
    __tablename__ = "fact_check_reports"

    id: Mapped[uuid.UUID] = uuid_pk()

    story_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stories.id", ondelete="CASCADE"),
        nullable=False,
    )

    agent_run_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("agent_runs.id", ondelete="SET NULL")
    )

    decision: Mapped[str] = mapped_column(String(40), nullable=False)

    risk_level: Mapped[str | None] = mapped_column(String(20))

    report: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
    )

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "decision IN ('verified', 'needs_revision', "
            "'insufficient_evidence', 'rejected')",
            name="ck_fact_check_decision",
        ),
        CheckConstraint(
            "risk_level IS NULL OR "
            "risk_level IN ('low', 'medium', 'high', 'critical')",
            name="ck_fact_check_risk_level",
        ),
        Index("ix_fact_check_reports_story_id", "story_id"),
    )


# --------------------------------------------------
# 18. EDITORIAL REVIEWS
# --------------------------------------------------

class EditorialReview(Base):
    __tablename__ = "editorial_reviews"

    id: Mapped[uuid.UUID] = uuid_pk()

    article_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("articles.id", ondelete="CASCADE"),
        nullable=False,
    )

    story_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("stories.id", ondelete="SET NULL")
    )

    agent_run_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("agent_runs.id", ondelete="SET NULL")
    )

    review_type: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="editorial_qa",
    )

    decision: Mapped[str] = mapped_column(String(50), nullable=False)

    score: Mapped[int | None] = mapped_column(Integer)

    report: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
    )

    requires_human_review: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
    )

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "score IS NULL OR (score BETWEEN 0 AND 100)",
            name="ck_editorial_reviews_score",
        ),
        Index("ix_editorial_reviews_article_id", "article_id"),
        Index("ix_editorial_reviews_story_id", "story_id"),
    )


# --------------------------------------------------
# 19. AGENT PROMPTS
# --------------------------------------------------

class AgentPrompt(Base):
    __tablename__ = "agent_prompts"

    id: Mapped[uuid.UUID] = uuid_pk()

    agent_name: Mapped[str] = mapped_column(String(100), nullable=False)

    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    prompt_text: Mapped[str] = mapped_column(Text, nullable=False)

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
    )

    created_by: Mapped[str | None] = mapped_column(String(100))

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        UniqueConstraint(
            "agent_name",
            "version",
            name="uq_agent_prompt_version",
        ),
        Index("ix_agent_prompts_agent_name", "agent_name"),
        Index("ix_agent_prompts_active", "agent_name", "is_active"),
    )


# --------------------------------------------------
# 20. WORKFLOW TRANSITIONS
# --------------------------------------------------

class WorkflowTransition(Base):
    __tablename__ = "workflow_transitions"

    id: Mapped[uuid.UUID] = uuid_pk()

    story_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("stories.id", ondelete="CASCADE")
    )

    article_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("articles.id", ondelete="SET NULL")
    )

    from_state: Mapped[str | None] = mapped_column(String(40))

    to_state: Mapped[str] = mapped_column(String(40), nullable=False)

    actor_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="workflow",
    )

    actor_id: Mapped[str | None] = mapped_column(String(100))

    reason: Mapped[str | None] = mapped_column(Text)

    details: Mapped[dict[str, Any] | None] = mapped_column(JSONB)

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        Index("ix_workflow_transitions_story_id", "story_id"),
        Index("ix_workflow_transitions_article_id", "article_id"),
        Index("ix_workflow_transitions_created_at", "created_at"),
    )


# --------------------------------------------------
# 21. HUMAN APPROVALS
# --------------------------------------------------

class HumanApproval(Base):
    __tablename__ = "human_approvals"

    id: Mapped[uuid.UUID] = uuid_pk()

    article_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("articles.id", ondelete="CASCADE"),
        nullable=False,
    )

    story_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("stories.id", ondelete="SET NULL")
    )

    decision: Mapped[str] = mapped_column(String(30), nullable=False)

    reviewer_id: Mapped[str | None] = mapped_column(String(100))

    comments: Mapped[str | None] = mapped_column(Text)

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "decision IN ('approved', 'rejected', 'needs_revision')",
            name="ck_human_approvals_decision",
        ),
        Index("ix_human_approvals_article_id", "article_id"),
        Index("ix_human_approvals_story_id", "story_id"),
    )


# --------------------------------------------------
# 22. LLM MODEL CONFIGS
# --------------------------------------------------

class LLMModelConfig(Base):
    __tablename__ = "llm_model_configs"

    id: Mapped[uuid.UUID] = uuid_pk()

    task_type: Mapped[str] = mapped_column(
        String(100),
        unique=True,
        nullable=False,
    )

    provider: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        default="deepseek",
        server_default="deepseek",
    )

    model: Mapped[str] = mapped_column(String(150), nullable=False)

    temperature: Mapped[float | None] = mapped_column()

    max_output_tokens: Mapped[int | None] = mapped_column(Integer)

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
    )

    created_at: Mapped[datetime] = created_at_column()

    updated_at: Mapped[datetime] = updated_at_column()

    __table_args__ = (
        Index("ix_llm_model_configs_task_type", "task_type"),
    )


# --------------------------------------------------
# 23. ADMIN USERS
# --------------------------------------------------

class AdminUser(Base):
    __tablename__ = "admin_users"

    id: Mapped[uuid.UUID] = uuid_pk()

    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)

    name: Mapped[str] = mapped_column(String(200), nullable=False)

    role: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="admin",
        server_default="admin",
    )

    password_hash: Mapped[str] = mapped_column(String(500), nullable=False)

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )

    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    created_at: Mapped[datetime] = created_at_column()

    updated_at: Mapped[datetime] = updated_at_column()

    __table_args__ = (
        CheckConstraint(
            "role IN ('admin', 'editor', 'viewer')",
            name="ck_admin_users_role",
        ),
        Index("ix_admin_users_role", "role"),
    )


# --------------------------------------------------
# 24. ADMIN SESSIONS
# --------------------------------------------------

class AdminSession(Base):
    __tablename__ = "admin_sessions"

    id: Mapped[uuid.UUID] = uuid_pk()

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("admin_users.id", ondelete="CASCADE"),
        nullable=False,
    )

    token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)

    csrf_token: Mapped[str] = mapped_column(String(128), nullable=False)

    ip_address: Mapped[str | None] = mapped_column(String(100))

    user_agent: Mapped[str | None] = mapped_column(String(500))

    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )

    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        Index("ix_admin_sessions_user_id", "user_id"),
        Index("ix_admin_sessions_expires_at", "expires_at"),
    )


# --------------------------------------------------
# 25. AGENT CONTROL STATES
# --------------------------------------------------

class AgentControlState(Base):
    __tablename__ = "agent_control_states"

    id: Mapped[uuid.UUID] = uuid_pk()

    agent_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("agents.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )

    is_paused: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )

    paused_reason: Mapped[str | None] = mapped_column(Text)

    paused_by: Mapped[str | None] = mapped_column(String(200))

    created_at: Mapped[datetime] = created_at_column()

    updated_at: Mapped[datetime] = updated_at_column()


# --------------------------------------------------
# 26. SYSTEM EVENTS
# --------------------------------------------------

class SystemEvent(Base):
    __tablename__ = "system_events"

    id: Mapped[uuid.UUID] = uuid_pk()

    event_type: Mapped[str] = mapped_column(String(100), nullable=False)

    severity: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="info",
        server_default="info",
    )

    source: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        default="system",
        server_default="system",
    )

    message: Mapped[str] = mapped_column(Text, nullable=False)

    details: Mapped[dict[str, Any] | None] = mapped_column(JSONB)

    entity_type: Mapped[str | None] = mapped_column(String(100))

    entity_id: Mapped[str | None] = mapped_column(String(100))

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "severity IN ('debug', 'info', 'warning', 'error', 'critical')",
            name="ck_system_events_severity",
        ),
        Index("ix_system_events_created_at", "created_at"),
        Index("ix_system_events_event_type", "event_type"),
        Index("ix_system_events_source", "source"),
    )


# --------------------------------------------------
# 27. SCHEDULED JOB CONFIGS
# --------------------------------------------------

class ScheduledJobConfig(Base):
    __tablename__ = "scheduled_job_configs"

    id: Mapped[uuid.UUID] = uuid_pk()

    job_name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)

    task_name: Mapped[str] = mapped_column(String(200), nullable=False)

    description: Mapped[str | None] = mapped_column(Text)

    interval_minutes: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=30,
        server_default="30",
    )

    enabled: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default="true",
    )

    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    last_status: Mapped[str | None] = mapped_column(String(30))

    last_error: Mapped[str | None] = mapped_column(Text)

    last_task_id: Mapped[str | None] = mapped_column(String(100))

    next_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    created_at: Mapped[datetime] = created_at_column()

    updated_at: Mapped[datetime] = updated_at_column()

    __table_args__ = (
        CheckConstraint(
            "interval_minutes BETWEEN 1 AND 1440",
            name="ck_scheduled_job_configs_interval",
        ),
        Index("ix_scheduled_job_configs_enabled", "enabled", "next_run_at"),
    )


# --------------------------------------------------
# 28. SYSTEM SETTINGS
# --------------------------------------------------

class SystemSetting(Base):
    __tablename__ = "system_settings"

    id: Mapped[uuid.UUID] = uuid_pk()

    key: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)

    value: Mapped[Any] = mapped_column(JSONB, nullable=False)

    updated_by: Mapped[str | None] = mapped_column(String(200))

    created_at: Mapped[datetime] = created_at_column()

    updated_at: Mapped[datetime] = updated_at_column()


# --------------------------------------------------
# 29. VIDEO PROJECTS (PHASE 8)
# --------------------------------------------------

VIDEO_STATUSES = (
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
)


class Video(Base):
    __tablename__ = "videos"

    id: Mapped[uuid.UUID] = uuid_pk()

    article_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("articles.id", ondelete="CASCADE"),
        nullable=False,
    )

    title: Mapped[str] = mapped_column(String(300), nullable=False)

    slug: Mapped[str] = mapped_column(String(350), unique=True, nullable=False)

    format: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="SHORT",
        server_default="SHORT",
    )

    status: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default="PLANNED",
        server_default="PLANNED",
    )

    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)

    fps: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=30,
        server_default="30",
    )

    target_duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False)

    current_script_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    current_storyboard_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    current_render_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    published_render_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))

    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    created_at: Mapped[datetime] = created_at_column()
    updated_at: Mapped[datetime] = updated_at_column()

    __table_args__ = (
        CheckConstraint(
            "format IN ('SHORT', 'LONG')",
            name="ck_videos_format",
        ),
        CheckConstraint(
            "status IN (" + ", ".join(f"'{s}'" for s in VIDEO_STATUSES) + ")",
            name="ck_videos_status",
        ),
        CheckConstraint(
            "width > 0 AND height > 0 AND fps > 0",
            name="ck_videos_dimensions",
        ),
        CheckConstraint(
            "target_duration_seconds > 0",
            name="ck_videos_target_duration",
        ),
        Index("ix_videos_article_id", "article_id"),
        Index("ix_videos_status", "status"),
        Index("ix_videos_format", "format"),
    )


class VideoScript(Base):
    __tablename__ = "video_scripts"

    id: Mapped[uuid.UUID] = uuid_pk()

    video_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("videos.id", ondelete="CASCADE"),
        nullable=False,
    )

    version: Mapped[int] = mapped_column(Integer, nullable=False)

    title: Mapped[str] = mapped_column(String(300), nullable=False)
    language: Mapped[str] = mapped_column(
        String(10),
        nullable=False,
        default="en",
        server_default="en",
    )

    hook: Mapped[str] = mapped_column(Text, nullable=False, default="")
    segments: Mapped[list[Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
        server_default=text("'[]'::jsonb"),
    )
    closing_text: Mapped[str] = mapped_column(Text, nullable=False, default="")
    source_urls: Mapped[list[Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
        server_default=text("'[]'::jsonb"),
    )

    target_duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    model_name: Mapped[str | None] = mapped_column(String(150))
    provider: Mapped[str | None] = mapped_column(String(50))
    prompt_version: Mapped[int | None] = mapped_column(Integer)

    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        UniqueConstraint("video_id", "version", name="uq_video_scripts_video_version"),
        CheckConstraint("version > 0", name="ck_video_scripts_version"),
        CheckConstraint(
            "target_duration_seconds > 0",
            name="ck_video_scripts_target_duration",
        ),
        Index("ix_video_scripts_video_id", "video_id"),
    )


class VideoStoryboard(Base):
    __tablename__ = "video_storyboards"

    id: Mapped[uuid.UUID] = uuid_pk()

    video_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("videos.id", ondelete="CASCADE"),
        nullable=False,
    )

    version: Mapped[int] = mapped_column(Integer, nullable=False)
    storyboard_data: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        UniqueConstraint("video_id", "version", name="uq_video_storyboards_video_version"),
        CheckConstraint("version > 0", name="ck_video_storyboards_version"),
        Index("ix_video_storyboards_video_id", "video_id"),
    )


class VideoAsset(Base):
    __tablename__ = "video_assets"

    id: Mapped[uuid.UUID] = uuid_pk()

    video_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("videos.id", ondelete="CASCADE"),
        nullable=False,
    )

    asset_type: Mapped[str] = mapped_column(String(40), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(500), nullable=False)
    source_url: Mapped[str | None] = mapped_column(String(2000))
    provider: Mapped[str | None] = mapped_column(String(100))
    license_type: Mapped[str | None] = mapped_column(String(100))
    license_url: Mapped[str | None] = mapped_column(String(2000))
    attribution: Mapped[str | None] = mapped_column(Text)
    checksum: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "asset_type IN ('image', 'background', 'illustration', 'audio', 'subtitle', 'video', 'music', 'other')",
            name="ck_video_assets_type",
        ),
        Index("ix_video_assets_video_id", "video_id"),
        Index("ix_video_assets_type", "asset_type"),
    )


class VideoRender(Base):
    __tablename__ = "video_renders"

    id: Mapped[uuid.UUID] = uuid_pk()

    video_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("videos.id", ondelete="CASCADE"),
        nullable=False,
    )

    version: Mapped[int] = mapped_column(Integer, nullable=False)
    render_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="final",
        server_default="final",
    )
    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="queued",
        server_default="queued",
    )
    storage_key: Mapped[str | None] = mapped_column(String(500))
    checksum: Mapped[str | None] = mapped_column(String(64))
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    duration_seconds: Mapped[float | None] = mapped_column()
    file_size_bytes: Mapped[int | None] = mapped_column(BigInteger)
    error_message: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = created_at_column()
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        UniqueConstraint("video_id", "version", name="uq_video_renders_video_version"),
        CheckConstraint("version > 0", name="ck_video_renders_version"),
        CheckConstraint(
            "render_type IN ('preview', 'final')",
            name="ck_video_renders_type",
        ),
        CheckConstraint(
            "status IN ('queued', 'rendering', 'completed', 'failed', 'cancelled')",
            name="ck_video_renders_status",
        ),
        Index("ix_video_renders_video_id", "video_id"),
        Index("ix_video_renders_status", "status"),
    )


class VideoApproval(Base):
    __tablename__ = "video_approvals"

    id: Mapped[uuid.UUID] = uuid_pk()

    video_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("videos.id", ondelete="CASCADE"),
        nullable=False,
    )
    render_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("video_renders.id", ondelete="CASCADE"),
        nullable=False,
    )

    reviewer_id: Mapped[str | None] = mapped_column(String(255))
    decision: Mapped[str] = mapped_column(String(30), nullable=False)
    comments: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = created_at_column()

    __table_args__ = (
        CheckConstraint(
            "decision IN ('approved', 'needs_revision', 'rejected')",
            name="ck_video_approvals_decision",
        ),
        Index("ix_video_approvals_video_id", "video_id"),
        Index("ix_video_approvals_render_id", "render_id"),
    )
