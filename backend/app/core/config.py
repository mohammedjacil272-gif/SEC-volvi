"""Application configuration loaded from environment variables."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_REPO_ROOT = Path(__file__).resolve().parents[3]
_BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Runtime settings for UDS Phase 1 backend."""

    model_config = SettingsConfigDict(
        env_file=(str(_REPO_ROOT / ".env"), str(_BACKEND_DIR / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    postgres_user: str = "uds_user"
    postgres_password: str = "uds_dev_password"
    postgres_db: str = "uds_phase1"
    postgres_host: str = "localhost"
    postgres_port: int = 5432

    database_url: str | None = None
    storage_timezone: str = "UTC"
    display_timezone: str = "Asia/Riyadh"
    app_env: str = "development"
    app_host: str = "127.0.0.1"
    app_port: int = 8000
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480
    max_upload_bytes: int = 10 * 1024 * 1024  # 10 MiB
    login_rate_limit_enabled: bool = True
    login_rate_limit_max_attempts: int = 10
    login_rate_limit_window_seconds: int = 60
    seed_default_password: str = "ChangeMe!Phase1Dev"

    @model_validator(mode="after")
    def _populate_database_url(self) -> Settings:
        if not self.database_url:
            self.database_url = (
                f"postgresql+psycopg://{self.postgres_user}:{self.postgres_password}"
                f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
            )
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
