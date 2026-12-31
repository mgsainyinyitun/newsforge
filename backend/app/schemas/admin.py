from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class AgentPauseRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class ApprovalDecisionRequest(BaseModel):
    comments: str | None = Field(default=None, max_length=4000)


class ArticleUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=300)
    summary: str | None = Field(default=None, max_length=5000)
    content: dict[str, Any] | None = None
    category: str | None = Field(default=None, max_length=100)
    seo_title: str | None = Field(default=None, max_length=300)
    seo_description: str | None = Field(default=None, max_length=500)
    featured_image_url: str | None = Field(default=None, max_length=2000)
    source_urls: list[str] | None = None
    change_reason: str | None = Field(default=None, max_length=2000)


class JobUpdateRequest(BaseModel):
    enabled: bool | None = None
    interval_minutes: int | None = Field(default=None, ge=1, le=1440)


class RuntimeSettingsUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_daily_llm_budget_usd: float | None = Field(default=None, ge=0.01, le=10000.0)
    max_monthly_llm_budget_usd: float | None = Field(
        default=None, ge=0.01, le=100000.0
    )
    max_concurrent_agent_runs: int | None = Field(default=None, ge=1, le=20)
    max_agent_retries: int | None = Field(default=None, ge=0, le=10)
    max_articles_per_day: int | None = Field(default=None, ge=1, le=100)
    max_research_sources: int | None = Field(default=None, ge=1, le=20)
    auto_publish_after_approval: bool | None = None
    video_tts_provider: str | None = Field(default=None, max_length=30)
    video_tts_google_voice: str | None = Field(default=None, max_length=120)
    video_tts_edge_voice: str | None = Field(default=None, max_length=120)
    video_tts_speaking_rate: float | None = Field(default=None, ge=0.75, le=1.3)
    video_tts_fallback_enabled: bool | None = None
    video_auto_max_per_run: int | None = Field(default=None, ge=1, le=10)
    video_auto_max_per_day: int | None = Field(default=None, ge=1, le=50)
    video_auto_format: str | None = Field(default=None, max_length=10)
    video_auto_publish: bool | None = None


class ModelConfigUpsertRequest(BaseModel):
    task_type: str = Field(min_length=2, max_length=100)
    provider: str = Field(default="deepseek", min_length=1, max_length=100)
    model: str = Field(min_length=2, max_length=150)
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    max_output_tokens: int | None = Field(default=None, ge=1, le=32768)
    is_active: bool = True


class PromptCreateRequest(BaseModel):
    agent_name: str = Field(min_length=2, max_length=100)
    prompt_text: str = Field(min_length=20, max_length=50000)
    created_by: str | None = Field(default=None, max_length=100)
