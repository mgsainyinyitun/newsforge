from typing import Any

from agents import Agent

from app.agents.factory import build_agent
from app.schemas.video.edit import VideoEditPlan


def build_video_editor_agent(
    *,
    instructions: str | None = None,
    model_name: str | None = None,
    provider: str | None = None,
    tools: list[Any] | None = None,
) -> Agent:
    return build_agent(
        agent_name="video_editor",
        task_type="video_edit",
        instructions=instructions,
        model_name=model_name,
        provider=provider,
        tools=[],
        output_type=VideoEditPlan,
    )
