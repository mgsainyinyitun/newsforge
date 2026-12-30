from typing import Any

from agents import Agent

from app.agents.factory import build_agent
from app.schemas.seo import SEOResult


def build_seo_agent(
    *,
    instructions: str | None = None,
    model_name: str | None = None,
    provider: str | None = None,
    tools: list[Any] | None = None,
) -> Agent:
    return build_agent(
        agent_name="seo",
        task_type="seo",
        instructions=instructions,
        model_name=model_name,
        provider=provider,
        tools=[],
        output_type=SEOResult,
    )
