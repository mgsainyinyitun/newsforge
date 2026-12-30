from typing import Any

from agents import Agent

from app.agents.factory import build_agent
from app.schemas.editorial_qa import QAReport


def build_editorial_qa_agent(
    *,
    instructions: str | None = None,
    model_name: str | None = None,
    provider: str | None = None,
    tools: list[Any] | None = None,
) -> Agent:
    return build_agent(
        agent_name="editorial_qa",
        task_type="editorial_qa",
        instructions=instructions,
        model_name=model_name,
        provider=provider,
        tools=[],
        output_type=QAReport,
    )
