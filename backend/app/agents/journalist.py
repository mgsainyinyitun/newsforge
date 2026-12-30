from typing import Any

from agents import Agent

from app.agents.factory import build_agent
from app.schemas.article import ArticleDraft


def build_journalist_agent(
    *,
    instructions: str | None = None,
    model_name: str | None = None,
    provider: str | None = None,
    tools: list[Any] | None = None,
) -> Agent:
    return build_agent(
        agent_name="journalist",
        task_type="writing",
        instructions=instructions,
        model_name=model_name,
        provider=provider,
        tools=[],
        output_type=ArticleDraft,
    )
