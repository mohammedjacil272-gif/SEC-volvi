"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings for UDS Phase 1 backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = (
        "postgresql+psycopg://uds_user:uds_dev_password@localhost:5432/uds_phase1"
    )
    storage_timezone: str = "UTC"
    display_timezone: str = "Asia/Riyadh"
    app_env: str = "development"
    app_host: str = "127.0.0.1"
    app_port: int = 8000
    jwt_secret_key: str = ""
    seed_default_password: str = "ChangeMe!Phase1Dev"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
