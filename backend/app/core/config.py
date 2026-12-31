from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Grey Box"
    app_env: str = "development"
    app_debug: bool = True

    database_url: str
    redis_url: str

    public_site_url: str = "http://localhost:3000"
    frontend_internal_url: str = "http://frontend:3000"

    admin_email: str = "admin@newsforge.local"
    admin_name: str = "Grey Box Administrator"
    admin_session_ttl_hours: int = 24
    admin_cookie_name: str = "nf_admin_session"
    admin_csrf_cookie_name: str = "nf_csrf_token"
    admin_secure_cookies: bool = False
    admin_login_max_attempts: int = 10
    admin_login_window_minutes: int = 15

    video_tts_provider: str = "google"
    video_tts_google_voice: str = "en-US-Chirp3-HD-Charon"
    video_tts_voice: str = "en-US-AriaNeural"
    video_tts_language_code: str = "en-US"
    video_tts_speaking_rate: float = 1.0
    video_tts_fallback_enabled: bool = True
    video_auto_max_per_run: int = 1
    video_auto_max_per_day: int = 3
    video_auto_format: str = "auto"
    video_auto_publish: bool = True
    google_tts_api_endpoint: str = ""
    video_renderer_url: str = "http://video-renderer:3900"
    video_render_timeout_seconds: int = 900

    model_config = SettingsConfigDict(
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def media_root(self) -> Path:
        return Path(__file__).resolve().parents[2] / "media"


settings = Settings()
