import json
from typing import Any
from uuid import uuid4

from agents import Agent, OpenAIChatCompletionsModel, set_tracing_disabled
from openai import AsyncOpenAI

from app.agents.prompt_loader import load_prompt_file
from app.core.llm_config import (
    SUPPORTED_PROVIDERS,
    llm_settings,
    normalize_provider,
    provider_api_key,
    provider_base_url,
)

set_tracing_disabled(True)

TASK_MODEL_ATTR = {
    "classification": "model_classification",
    "research": "model_research",
    "fact_check": "model_fact_check",
    "writing": "model_writing",
    "editorial_qa": "model_editorial_qa",
    "seo": "model_seo",
    "editor_in_chief": "model_editor_in_chief",
    "video_script": "model_video_script",
    "video_storyboard": "model_video_storyboard",
    "video_edit": "model_video_edit",
}

TASK_DEFAULTS = {
    "classification": "deepseek-flash",
    "research": "deepseek-flash",
    "fact_check": "deepseek-v4-pro",
    "writing": "deepseek-flash",
    "editorial_qa": "deepseek-v4-pro",
    "seo": "deepseek-flash",
    "editor_in_chief": "deepseek-v4-pro",
    "video_script": "deepseek-flash",
    "video_storyboard": "deepseek-flash",
    "video_edit": "deepseek-flash",
}

AGENT_DESCRIPTIONS = {
    "researcher": "Investigates news stories and gathers verifiable evidence",
    "fact_checker": "Challenges research and verifies factual claims",
    "journalist": "Writes original structured English-language articles",
    "editorial_qa": "Reviews drafts for accuracy, quality and policy risks",
    "seo": "Prepares search and social metadata without changing facts",
    "editor_in_chief": "Coordinates the editorial workflow and reviews results",
    "video_scriptwriter": "Converts verified articles into short and long video narration scripts",
    "storyboard_director": "Converts video scripts into timed animated scene storyboards",
    "video_editor": "Reads scripts and storyboards to direct shots, character performances, props, camera moves and animation timing",
}


def _pricing_for_model(
    model_name: str, provider: str = "deepseek"
) -> tuple[float, float]:
    lowered = (model_name or "").lower()
    if normalize_provider(provider) == "opencode":
        if "pro" in lowered:
            return (
                llm_settings.opencode_pro_input_cost_per_million_usd,
                llm_settings.opencode_pro_output_cost_per_million_usd,
            )
        return (
            llm_settings.opencode_input_cost_per_million_usd,
            llm_settings.opencode_output_cost_per_million_usd,
        )
    if "pro" in lowered:
        return (
            llm_settings.deepseek_v4_pro_input_cost_per_million_usd,
            llm_settings.deepseek_v4_pro_output_cost_per_million_usd,
        )
    return (
        llm_settings.deepseek_flash_input_cost_per_million_usd,
        llm_settings.deepseek_flash_output_cost_per_million_usd,
    )


def estimate_usage_cost(
    model_name: str,
    input_tokens: int,
    output_tokens: int,
    provider: str = "deepseek",
) -> float:
    input_price, output_price = _pricing_for_model(model_name, provider)
    cost = (max(0, input_tokens) / 1_000_000 * input_price) + (
        max(0, output_tokens) / 1_000_000 * output_price
    )
    return round(cost, 6)


def default_model_for_task(task_type: str) -> str:
    attr = TASK_MODEL_ATTR.get(task_type)
    if attr:
        value = getattr(llm_settings, attr, None)
        if value:
            return value
    return TASK_DEFAULTS.get(task_type, llm_settings.model_research)


def create_openai_client(provider: str = "deepseek") -> AsyncOpenAI:
    normalized = normalize_provider(provider)
    if normalized not in SUPPORTED_PROVIDERS:
        raise ValueError(
            f"Unsupported LLM provider '{provider}'. Supported providers: "
            + ", ".join(SUPPORTED_PROVIDERS)
        )
    api_key = provider_api_key(normalized)
    if not api_key:
        env_name = "OPENCODE_API_KEY" if normalized == "opencode" else "DEEPSEEK_API_KEY"
        raise ValueError(f"{env_name} is not configured")
    default_headers: dict[str, str] | None = None
    if normalized == "opencode":
        session_id = (
            llm_settings.opencode_session_id.strip()
            or f"newsforge-{uuid4()}"
        )
        default_headers = {
            "x-opencode-session": session_id,
            "User-Agent": "newsforge-ai/1.0",
        }
    return AsyncOpenAI(
        api_key=api_key,
        base_url=provider_base_url(normalized),
        timeout=llm_settings.llm_request_timeout_seconds,
        max_retries=0,
        default_headers=default_headers,
    )


def build_model(
    task_type: str,
    model_name: str | None = None,
    provider: str | None = None,
) -> OpenAIChatCompletionsModel:
    resolved_provider = normalize_provider(provider)
    resolved_model = model_name or default_model_for_task(task_type)
    return OpenAIChatCompletionsModel(
        model=resolved_model,
        openai_client=create_openai_client(resolved_provider),
    )


def build_agent(
    *,
    agent_name: str,
    task_type: str,
    instructions: str | None = None,
    model_name: str | None = None,
    provider: str | None = None,
    tools: list[Any] | None = None,
    output_type: type[Any] | None = None,
) -> Agent:
    prompt = instructions if instructions is not None else load_prompt_file(agent_name)
    if output_type is not None:
        schema = json.dumps(output_type.model_json_schema(), ensure_ascii=False, indent=2)
        prompt = (
            f"{prompt}\n\n"
            "OUTPUT FORMAT:\n"
            "Return only one valid JSON object that conforms to the JSON Schema below. "
            "Do not wrap the JSON in markdown code fences and do not include any text "
            "outside the JSON object.\n\n"
            f"{schema}"
        )
    return Agent(
        name=agent_name,
        instructions=prompt,
        model=build_model(task_type, model_name=model_name, provider=provider),
        tools=list(tools or []),
    )
