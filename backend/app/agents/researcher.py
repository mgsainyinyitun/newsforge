from typing import Any

from agents import Agent

from app.agents.factory import build_agent
from app.schemas.research import ResearchReport


def build_researcher_agent(
    *,
    tools: list[Any],
    instructions: str | None = None,
    model_name: str | None = None,
    provider: str | None = None,
) -> Agent:
    return build_agent(
        agent_name="researcher",
        task_type="research",
        instructions=instructions,
        model_name=model_name,
        provider=provider,
        tools=tools,
        output_type=ResearchReport,
    )
