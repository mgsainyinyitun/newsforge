from uuid import UUID

from pydantic import BaseModel, Field


class StoryCreateRequest(BaseModel):
    headline: str = Field(min_length=5, max_length=500)
    description: str | None = None
    category: str | None = None
    source_ids: list[UUID] = Field(default_factory=list)
    run_now: bool = False


class ApprovalDecisionRequest(BaseModel):
    reviewer_id: str | None = Field(default=None, max_length=100)
    comments: str | None = None


class LLMModelConfigUpdate(BaseModel):
    task_type: str = Field(min_length=2, max_length=100)
    provider: str = Field(default="deepseek", max_length=100)
    model: str = Field(min_length=2, max_length=150)
    temperature: float | None = None
    max_output_tokens: int | None = None
    is_active: bool = True


class AgentPromptCreate(BaseModel):
    agent_name: str = Field(min_length=2, max_length=100)
    prompt_text: str = Field(min_length=20)
    created_by: str | None = Field(default=None, max_length=100)
