from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.llm_config import llm_settings
from app.models import SystemSetting
from app.services.video.tts.voices import EDGE_VOICE_IDS, GOOGLE_VOICE_IDS

RUNTIME_SETTING_RULES: dict[str, dict[str, Any]] = {
    "max_daily_llm_budget_usd": {"type": float, "min": 0.01, "max": 10000.0},
    "max_monthly_llm_budget_usd": {"type": float, "min": 0.01, "max": 100000.0},
    "max_concurrent_agent_runs": {"type": int, "min": 1, "max": 20},
    "max_agent_retries": {"type": int, "min": 0, "max": 10},
    "max_articles_per_day": {"type": int, "min": 1, "max": 100},
    "max_research_sources": {"type": int, "min": 1, "max": 20},
    "auto_publish_after_approval": {"type": bool},
    "video_tts_provider": {"type": str, "choices": {"google", "edge"}},
    "video_tts_google_voice": {"type": str, "choices": set(GOOGLE_VOICE_IDS)},
    "video_tts_edge_voice": {"type": str, "choices": set(EDGE_VOICE_IDS)},
    "video_tts_speaking_rate": {"type": float, "min": 0.75, "max": 1.3},
    "video_tts_fallback_enabled": {"type": bool},
    "video_auto_max_per_run": {"type": int, "min": 1, "max": 10},
    "video_auto_max_per_day": {"type": int, "min": 1, "max": 50},
    "video_auto_format": {"type": str, "choices": {"auto", "SHORT", "LONG"}},
    "video_auto_publish": {"type": bool},
}


def env_default_settings() -> dict[str, Any]:
    return {
        "max_daily_llm_budget_usd": float(llm_settings.max_daily_llm_budget_usd),
        "max_monthly_llm_budget_usd": float(llm_settings.max_monthly_llm_budget_usd),
        "max_concurrent_agent_runs": int(llm_settings.max_concurrent_agent_runs),
        "max_agent_retries": int(llm_settings.max_agent_retries),
        "max_articles_per_day": int(llm_settings.max_articles_per_day),
        "max_research_sources": int(llm_settings.max_research_sources),
        "auto_publish_after_approval": bool(llm_settings.auto_publish_after_approval),
        "video_tts_provider": str(settings.video_tts_provider or "google"),
        "video_tts_google_voice": str(settings.video_tts_google_voice or "en-US-Chirp3-HD-Charon"),
        "video_tts_edge_voice": str(settings.video_tts_voice or "en-US-AriaNeural"),
        "video_tts_speaking_rate": float(settings.video_tts_speaking_rate or 1.0),
        "video_tts_fallback_enabled": bool(settings.video_tts_fallback_enabled),
        "video_auto_max_per_run": int(settings.video_auto_max_per_run or 1),
        "video_auto_max_per_day": int(settings.video_auto_max_per_day or 3),
        "video_auto_format": str(settings.video_auto_format or "auto"),
        "video_auto_publish": bool(settings.video_auto_publish),
    }


def validate_runtime_value(key: str, value: Any) -> Any:
    rule = RUNTIME_SETTING_RULES.get(key)
    if rule is None:
        raise ValueError(f"Unknown setting: {key}")
    expected_type = rule["type"]
    try:
        if expected_type is bool:
            if isinstance(value, bool):
                return value
            if isinstance(value, str):
                lowered = value.strip().lower()
                if lowered in {"true", "1", "yes", "on"}:
                    return True
                if lowered in {"false", "0", "no", "off"}:
                    return False
            raise ValueError
        if expected_type is str:
            if not isinstance(value, str):
                raise ValueError
            coerced_str = value.strip()
            choices = rule.get("choices")
            if choices and coerced_str not in choices:
                raise ValueError(
                    f"Invalid value for {key}: must be one of {sorted(choices)}"
                )
            if not coerced_str:
                raise ValueError(f"Invalid value for {key}: must not be empty")
            return coerced_str
        if expected_type is int:
            if isinstance(value, bool):
                raise ValueError
            coerced = int(value)
        else:
            coerced = float(value)
    except (TypeError, ValueError) as exc:
        message = str(exc)
        if message.startswith("Invalid value for"):
            raise ValueError(message) from exc
        raise ValueError(
            f"Invalid value for {key}: expected {expected_type.__name__}"
        ) from exc
    if expected_type is not bool and (
        coerced < rule["min"] or coerced > rule["max"]
    ):
        raise ValueError(
            f"{key} must be between {rule['min']} and {rule['max']}"
        )
    return coerced


async def get_effective_settings(session: AsyncSession) -> dict[str, Any]:
    values = env_default_settings()
    rows = (
        await session.execute(
            select(SystemSetting).where(SystemSetting.key.in_(RUNTIME_SETTING_RULES))
        )
    ).scalars().all()
    for row in rows:
        if row.key not in RUNTIME_SETTING_RULES:
            continue
        try:
            values[row.key] = validate_runtime_value(row.key, row.value)
        except ValueError:
            continue
    return values


async def get_runtime_limits() -> dict[str, Any]:
    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        return await get_effective_settings(session)


async def update_runtime_settings(
    session: AsyncSession,
    *,
    updates: dict[str, Any],
    actor: str | None = None,
) -> dict[str, Any]:
    validated: dict[str, Any] = {}
    for key, value in updates.items():
        if value is None:
            continue
        if key not in RUNTIME_SETTING_RULES:
            raise ValueError(f"Unknown setting: {key}")
        validated[key] = validate_runtime_value(key, value)

    if not validated:
        raise ValueError("No valid setting values supplied")

    existing = {
        row.key: row
        for row in (
            await session.execute(
                select(SystemSetting).where(SystemSetting.key.in_(validated))
            )
        )
        .scalars()
        .all()
    }
    for key, value in validated.items():
        row = existing.get(key)
        if row is None:
            session.add(
                SystemSetting(key=key, value=value, updated_by=actor)
            )
        else:
            row.value = value
            row.updated_by = actor
    await session.flush()
    return await get_effective_settings(session)
