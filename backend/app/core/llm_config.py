from pydantic_settings import BaseSettings, SettingsConfigDict

SUPPORTED_PROVIDERS = ("deepseek", "opencode")

PROVIDER_ALIASES = {
    "deepseek": "deepseek",
    "open-code": "opencode",
    "opencode-console": "opencode",
    "opencode_console": "opencode",
    "opencode-go": "opencode",
    "opencode_go": "opencode",
}


class LLMSettings(BaseSettings):
    deepseek_api_key: str = ""
    deepseek_base_url: str = "https://api.deepseek.com"

    opencode_api_key: str = ""
    opencode_base_url: str = "https://opencode.ai/inference/openai/v1"
    opencode_session_id: str = ""

    model_classification: str = "deepseek-flash"
    model_research: str = "deepseek-flash"
    model_fact_check: str = "deepseek-v4-pro"
    model_writing: str = "deepseek-flash"
    model_editorial_qa: str = "deepseek-v4-pro"
    model_seo: str = "deepseek-flash"
    model_editor_in_chief: str = "deepseek-v4-pro"
    model_video_script: str = "deepseek-flash"
    model_video_storyboard: str = "deepseek-flash"
    model_video_edit: str = "deepseek-flash"

    max_daily_llm_budget_usd: float = 2.0
    max_monthly_llm_budget_usd: float = 30.0
    max_agent_retries: int = 2
    max_research_sources: int = 5
    max_articles_per_day: int = 5
    max_concurrent_agent_runs: int = 2
    auto_publish_after_approval: bool = False

    llm_request_timeout_seconds: float = 180.0
    llm_default_input_tokens: int = 1500
    llm_default_output_tokens: int = 700

    deepseek_flash_input_cost_per_million_usd: float = 0.28
    deepseek_flash_output_cost_per_million_usd: float = 0.42
    deepseek_v4_pro_input_cost_per_million_usd: float = 0.56
    deepseek_v4_pro_output_cost_per_million_usd: float = 1.68

    opencode_input_cost_per_million_usd: float = 0.15
    opencode_output_cost_per_million_usd: float = 0.60
    opencode_pro_input_cost_per_million_usd: float = 0.66
    opencode_pro_output_cost_per_million_usd: float = 1.98

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


llm_settings = LLMSettings()


def normalize_provider(provider: str | None) -> str:
    value = (provider or "deepseek").strip().lower()
    return PROVIDER_ALIASES.get(value, value) or "deepseek"


def provider_api_key(provider: str | None) -> str:
    normalized = normalize_provider(provider)
    if normalized == "opencode":
        return (llm_settings.opencode_api_key or "").strip()
    if normalized == "deepseek":
        return (llm_settings.deepseek_api_key or "").strip()
    return ""


def provider_base_url(provider: str | None) -> str:
    normalized = normalize_provider(provider)
    if normalized == "opencode":
        return llm_settings.opencode_base_url
    if normalized == "deepseek":
        return llm_settings.deepseek_base_url
    return ""


def provider_is_configured(provider: str | None) -> bool:
    return bool(provider_api_key(provider))
