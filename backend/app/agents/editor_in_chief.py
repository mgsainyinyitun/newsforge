from typing import Any

from agents import Agent

from app.agents.factory import build_agent
from app.schemas.editorial_qa import EditorInChiefReport


def build_editor_in_chief_agent(
    *,
    instructions: str | None = None,
    model_name: str | None = None,
    provider: str | None = None,
    tools: list[Any] | None = None,
) -> Agent:
    return build_agent(
        agent_name="editor_in_chief",
        task_type="editor_in_chief",
        instructions=instructions,
        model_name=model_name,
        provider=provider,
        tools=[],
        output_type=EditorInChiefReport,
    )
