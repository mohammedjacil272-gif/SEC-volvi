"""Application configuration loaded from environment variables."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

_REPO_ROOT = Path(__file__).resolve().parents[3]
_BACKEND_DIR = Path(__file__).resolve().parents[2]

_DEFAULT_CORS_ORIGINS: list[str] = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

_INSECURE_SECRET_MARKERS: tuple[str, ...] = (
    "change_me",
    "change-me",
    "changeme",
    "placeholder",
    "replace_me",
    "replace-me",
    "your_secret",
    "your-secret",
    "example_secret",
    "example-secret",
)
_EXACT_INSECURE_SECRETS: frozenset[str] = frozenset(
    {
        "secret",
        "default",
        "dev",
        "development",
        "test",
        "password",
        "jwt_secret",
        "jwt_secret_key",
    }
)
_MIN_PROD_JWT_SECRET_LENGTH = 32


def validate_jwt_secret(app_env: str, jwt_secret_key: str) -> None:
    """Fail fast when running in production with an empty, short, or placeholder JWT secret."""
    if app_env.strip().lower() != "production":
        return

    secret = (jwt_secret_key or "").strip()
    if not secret:
        raise ValueError("JWT_SECRET_KEY must be set when APP_ENV=production")
    if len(secret) < _MIN_PROD_JWT_SECRET_LENGTH:
        raise ValueError(
            f"JWT_SECRET_KEY must be at least {_MIN_PROD_JWT_SECRET_LENGTH} characters "
            "when APP_ENV=production"
        )
    lowered = secret.lower()
    if lowered in _EXACT_INSECURE_SECRETS or any(
        marker in lowered for marker in _INSECURE_SECRET_MARKERS
    ):
        raise ValueError(
            "JWT_SECRET_KEY must not use a placeholder value when APP_ENV=production"
        )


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
    cors_allowed_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: list(_DEFAULT_CORS_ORIGINS)
    )
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480
    max_upload_bytes: int = 10 * 1024 * 1024  # 10 MiB
    login_rate_limit_enabled: bool = True
    login_rate_limit_max_attempts: int = 10
    login_rate_limit_window_seconds: int = 60
    seed_default_password: str = "ChangeMe!Phase1Dev"

    @field_validator("cors_allowed_origins", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: Any) -> list[str]:
        if value is None:
            return list(_DEFAULT_CORS_ORIGINS)
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            if raw.startswith("["):
                parsed = json.loads(raw)
                if not isinstance(parsed, list):
                    raise ValueError("CORS_ALLOWED_ORIGINS JSON value must be a list of origins")
                return [str(item).strip() for item in parsed if str(item).strip()]
            return [item.strip() for item in raw.split(",") if item.strip()]
        if isinstance(value, (list, tuple, set)):
            return [str(item).strip() for item in value if str(item).strip()]
        raise ValueError("CORS_ALLOWED_ORIGINS must be a comma-separated string or JSON list")

    @model_validator(mode="after")
    def _populate_and_validate(self) -> Settings:
        if not self.database_url:
            self.database_url = (
                f"postgresql+psycopg://{self.postgres_user}:{self.postgres_password}"
                f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
            )
        validate_jwt_secret(self.app_env, self.jwt_secret_key)
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
