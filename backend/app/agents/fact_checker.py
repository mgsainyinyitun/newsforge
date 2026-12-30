from typing import Any

from agents import Agent

from app.agents.factory import build_agent
from app.schemas.fact_check import FactCheckReport


def build_fact_checker_agent(
    *,
    tools: list[Any],
    instructions: str | None = None,
    model_name: str | None = None,
    provider: str | None = None,
) -> Agent:
    return build_agent(
        agent_name="fact_checker",
        task_type="fact_check",
        instructions=instructions,
        model_name=model_name,
        provider=provider,
        tools=tools,
        output_type=FactCheckReport,
    )
