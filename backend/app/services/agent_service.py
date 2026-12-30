import asyncio
import json
import logging
import re
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Callable
from uuid import UUID

from agents import Agent, RunConfig, Runner
from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.factory import (
    AGENT_DESCRIPTIONS,
    build_model,
    default_model_for_task,
    estimate_usage_cost,
)
from app.agents.prompt_loader import load_prompt_file
from app.core.exceptions import AgentExecutionError, BudgetExceededError
from app.core.llm_config import (
    SUPPORTED_PROVIDERS,
    llm_settings,
    normalize_provider,
    provider_is_configured,
)
from app.db.session import AsyncSessionLocal
from app.models import (
    Agent as AgentRow,
    AgentEvent,
    AgentPrompt,
    AgentRun,
    LLMModelConfig,
)
from app.services.agent_control_service import check_agent_available
from app.services.budget_service import (
    check_budget,
    check_concurrency,
    record_llm_usage,
)

logger = logging.getLogger(__name__)


def _parse_json_output(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    if not text:
        raise AgentExecutionError("Agent returned empty output")

    fence_match = re.match(
        r"^```(?:json|JSON)?\s*(.*?)\s*```$",
        text,
        flags=re.DOTALL,
    )
    candidates = []
    if fence_match:
        candidates.append(fence_match.group(1).strip())
    candidates.append(text)

    for candidate in candidates:
        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        if isinstance(parsed, dict):
            return parsed

    decoder = json.JSONDecoder()
    for match in re.finditer(r"\{", text):
        try:
            parsed, _ = decoder.raw_decode(text, match.start())
        except (json.JSONDecodeError, ValueError):
            continue
        if isinstance(parsed, dict):
            return parsed

    raise AgentExecutionError(
        f"Agent output did not contain a valid JSON object: {text[:500]}"
    )


@dataclass
class AgentExecutionResult:
    run_id: UUID
    output: Any
    output_data: dict[str, Any]
    model_name: str
    input_tokens: int
    output_tokens: int
    estimated_cost_usd: float
    duration_ms: int
    estimated_usage: bool


async def resolve_model_for_task(
    session: AsyncSession, task_type: str
) -> tuple[str, str]:
    result = await session.execute(
        select(LLMModelConfig)
        .where(
            LLMModelConfig.task_type == task_type,
            LLMModelConfig.is_active.is_(True),
        )
        .order_by(LLMModelConfig.updated_at.desc())
        .limit(1)
    )
    config = result.scalar_one_or_none()
    if config is not None:
        provider = normalize_provider(config.provider)
        if provider in SUPPORTED_PROVIDERS:
            return provider, config.model
        logger.warning(
            "Unsupported provider %s configured for %s; using DeepSeek default",
            config.provider,
            task_type,
        )
    return "deepseek", default_model_for_task(task_type)


async def get_active_prompt(session: AsyncSession, agent_name: str) -> str:
    result = await session.execute(
        select(AgentPrompt)
        .where(
            AgentPrompt.agent_name == agent_name,
            AgentPrompt.is_active.is_(True),
        )
        .order_by(AgentPrompt.version.desc())
        .limit(1)
    )
    prompt = result.scalar_one_or_none()
    if prompt is not None:
        return prompt.prompt_text
    return load_prompt_file(agent_name)


async def ensure_agent_row(
    session: AsyncSession,
    *,
    agent_name: str,
    role: str,
    provider: str,
    model_name: str,
) -> AgentRow:
    result = await session.execute(select(AgentRow).where(AgentRow.name == agent_name))
    agent_row = result.scalar_one_or_none()
    if agent_row is None:
        agent_row = AgentRow(
            name=agent_name,
            role=role,
            description=AGENT_DESCRIPTIONS.get(agent_name),
            provider=provider,
            model=model_name,
            is_active=True,
        )
        session.add(agent_row)
        await session.flush()
    else:
        agent_row.role = role or agent_row.role
        agent_row.provider = provider
        agent_row.model = model_name
    return agent_row


async def log_agent_event(
    session: AsyncSession,
    *,
    agent_run_id: UUID | None,
    event_type: str,
    message: str,
    details: dict[str, Any] | None = None,
) -> AgentEvent:
    event = AgentEvent(
        agent_run_id=agent_run_id,
        event_type=event_type,
        message=message[:4000],
        details=details,
    )
    session.add(event)
    return event


async def execute_agent(
    *,
    agent_name: str,
    role: str,
    task_type: str,
    story_id: UUID | None,
    input_data: dict[str, Any],
    input_text: str,
    output_type: type[BaseModel],
    agent_factory: Callable[..., Agent],
    tools: list[Any] | None = None,
    instructions: str | None = None,
    max_turns: int = 12,
) -> AgentExecutionResult:
    async with AsyncSessionLocal() as session:
        await check_budget(session)
        await check_concurrency(session)
        provider, model_name = await resolve_model_for_task(session, task_type)
        if not provider_is_configured(provider):
            env_name = (
                "OPENCODE_API_KEY" if provider == "opencode" else "DEEPSEEK_API_KEY"
            )
            raise BudgetExceededError(
                f"{env_name} is not configured for provider '{provider}'"
            )
        agent_row = await ensure_agent_row(
            session,
            agent_name=agent_name,
            role=role,
            provider=provider,
            model_name=model_name,
        )
        await check_agent_available(session, agent_row)
        prompt = instructions if instructions is not None else await get_active_prompt(session, agent_name)

        run_row = AgentRun(
            agent_id=agent_row.id,
            story_id=story_id,
            status="running",
            task_type=task_type,
            input_data=input_data,
            started_at=datetime.now(timezone.utc),
        )
        session.add(run_row)
        await session.flush()
        run_id = run_row.id
        await log_agent_event(
            session,
            agent_run_id=run_id,
            event_type="agent_run.started",
            message=f"{agent_name} started",
            details={
                "model": model_name,
                "provider": provider,
                "task_type": task_type,
            },
        )
        await session.commit()

    started_monotonic = time.monotonic()
    overall_timeout = max(60.0, llm_settings.llm_request_timeout_seconds * 5)

    try:
        agent = agent_factory(
            instructions=prompt,
            model_name=model_name,
            provider=provider,
            tools=tools or [],
        )
        run_config = RunConfig(
            tracing_disabled=True,
            workflow_name=f"newsforge:{agent_name}",
        )
        result = await asyncio.wait_for(
            Runner.run(
                agent,
                input_text,
                max_turns=max_turns,
                run_config=run_config,
            ),
            timeout=overall_timeout,
        )

        raw_output = result.final_output
        if raw_output is None:
            raise AgentExecutionError(f"{agent_name} returned no output")

        try:
            if isinstance(raw_output, BaseModel):
                payload = raw_output.model_dump(mode="python")
            elif isinstance(raw_output, dict):
                payload = raw_output
            elif isinstance(raw_output, str):
                payload = _parse_json_output(raw_output)
            else:
                raise AgentExecutionError(
                    f"{agent_name} returned an unexpected output type: {type(raw_output).__name__}"
                )
            output_model = output_type.model_validate(payload)
        except AgentExecutionError:
            raise
        except (ValidationError, ValueError, TypeError) as exc:
            raise AgentExecutionError(f"Invalid structured output from {agent_name}: {exc}") from exc

        output_json = output_model.model_dump(mode="json")

        input_tokens = 0
        output_tokens = 0
        estimated_usage = False
        try:
            usage = result.context_wrapper.usage
            input_tokens = int(getattr(usage, "input_tokens", 0) or 0)
            output_tokens = int(getattr(usage, "output_tokens", 0) or 0)
        except Exception:
            logger.exception("Could not read SDK usage for %s", agent_name)

        if input_tokens <= 0 and output_tokens <= 0:
            input_tokens = llm_settings.llm_default_input_tokens
            output_tokens = llm_settings.llm_default_output_tokens
            estimated_usage = True
        else:
            if input_tokens <= 0:
                input_tokens = llm_settings.llm_default_input_tokens
                estimated_usage = True
            if output_tokens <= 0:
                output_tokens = llm_settings.llm_default_output_tokens
                estimated_usage = True

        duration_ms = int((time.monotonic() - started_monotonic) * 1000)
        cost_usd = estimate_usage_cost(
            model_name, input_tokens, output_tokens, provider=provider
        )

        async with AsyncSessionLocal() as session:
            run_row = await session.get(AgentRun, run_id)
            if run_row is not None:
                run_row.status = "completed"
                run_row.output_data = output_json
                run_row.finished_at = datetime.now(timezone.utc)
            await record_llm_usage(
                session,
                agent_run_id=run_id,
                provider=provider,
                model=model_name,
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                estimated_cost_usd=cost_usd,
                duration_ms=duration_ms,
            )
            await log_agent_event(
                session,
                agent_run_id=run_id,
                event_type="agent_run.completed",
                message=f"{agent_name} completed",
                details={
                    "model": model_name,
                    "provider": provider,
                    "input_tokens": input_tokens,
                    "output_tokens": output_tokens,
                    "estimated_cost_usd": cost_usd,
                    "duration_ms": duration_ms,
                    "estimated_usage": estimated_usage,
                },
            )
            await session.commit()

        return AgentExecutionResult(
            run_id=run_id,
            output=output_model,
            output_data=output_json,
            model_name=model_name,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            estimated_cost_usd=cost_usd,
            duration_ms=duration_ms,
            estimated_usage=estimated_usage,
        )

    except Exception as exc:
        duration_ms = int((time.monotonic() - started_monotonic) * 1000)
        message = str(exc) or exc.__class__.__name__
        if isinstance(exc, asyncio.TimeoutError):
            message = f"{agent_name} timed out after {overall_timeout:.0f}s"
        logger.warning("Agent %s failed: %s", agent_name, message)

        conservative_input = llm_settings.llm_default_input_tokens
        conservative_output = llm_settings.llm_default_output_tokens
        conservative_cost = estimate_usage_cost(
            model_name,
            conservative_input,
            conservative_output,
            provider=provider,
        )

        try:
            async with AsyncSessionLocal() as session:
                run_row = await session.get(AgentRun, run_id)
                if run_row is not None:
                    run_row.status = "failed"
                    run_row.error_message = message[:4000]
                    run_row.finished_at = datetime.now(timezone.utc)
                await record_llm_usage(
                    session,
                    agent_run_id=run_id,
                    provider=provider,
                    model=model_name,
                    input_tokens=conservative_input,
                    output_tokens=conservative_output,
                    estimated_cost_usd=conservative_cost,
                    duration_ms=duration_ms,
                )
                await log_agent_event(
                    session,
                    agent_run_id=run_id,
                    event_type="agent_run.failed",
                    message=f"{agent_name} failed: {message}"[:4000],
                    details={
                        "error": message[:2000],
                        "provider": provider,
                        "model": model_name,
                        "duration_ms": duration_ms,
                        "estimated_usage": True,
                        "estimated_cost_usd": conservative_cost,
                    },
                )
                await session.commit()
        except Exception:
            logger.exception("Failed to persist agent failure for run %s", run_id)

        if isinstance(exc, AgentExecutionError):
            raise
        raise AgentExecutionError(message) from exc
