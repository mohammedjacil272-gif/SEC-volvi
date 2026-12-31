"""Unit and API tests for JWT_SECRET_KEY startup validation and CORS/500 safety."""

from __future__ import annotations

from fastapi.testclient import TestClient
import pytest

from app.core.config import Settings, get_settings
from app.main import create_app


# ---------------------------------------------------------------------------
# JWT_SECRET_KEY startup validation
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "bad_secret",
    [
        "",
        "   ",
        "too-short-secret",
        "a" * 31,
        "CHANGE_ME_BEFORE_PRODUCTION",
        "CHANGE_ME_BEFORE_PRODUCTION_1234567890",
        "this-is-a-placeholder-secret-value-123456",
        "my-changeme-secret-value-0123456789abcdef",
    ],
)
def test_production_rejects_missing_short_or_placeholder_jwt_secret(
    bad_secret: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(app_env="production", jwt_secret_key=bad_secret)

    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET_KEY", bad_secret)
    get_settings.cache_clear()
    try:
        with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
            create_app()
    finally:
        get_settings.cache_clear()


def test_production_accepts_strong_32_plus_char_jwt_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    strong_secret = "xK9pQ2vL7mR4wT8yB3nF6jH1cD5sA0zE"  # 32 chars
    assert len(strong_secret) == 32
    settings = Settings(app_env="production", jwt_secret_key=strong_secret)
    assert settings.jwt_secret_key == strong_secret

    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET_KEY", strong_secret)
    get_settings.cache_clear()
    try:
        app = create_app()
        assert app is not None
    finally:
        get_settings.cache_clear()


def test_dev_and_test_allow_non_prod_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    for env_name in ("development", "test"):
        settings = Settings(app_env=env_name, jwt_secret_key="dev-short-key")
        assert settings.app_env == env_name

    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("JWT_SECRET_KEY", "dev-short-key")
    get_settings.cache_clear()
    try:
        app = create_app()
        assert app is not None
    finally:
        get_settings.cache_clear()


# ---------------------------------------------------------------------------
# Configurable CORS origins & unhandled 500 CORS header preservation
# ---------------------------------------------------------------------------


def test_cors_allowed_origins_parsing() -> None:
    # Default origins (unset)
    default_cfg = Settings(_env_file=None, app_env="test", jwt_secret_key="dev")
    assert default_cfg.cors_allowed_origins == [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    # Comma-separated env string
    csv_cfg = Settings(
        _env_file=None,
        app_env="test",
        jwt_secret_key="dev",
        cors_allowed_origins="https://portal.example.com, https://admin.example.com ",
    )
    assert csv_cfg.cors_allowed_origins == [
        "https://portal.example.com",
        "https://admin.example.com",
    ]

    # JSON array env string
    json_cfg = Settings(
        _env_file=None,
        app_env="test",
        jwt_secret_key="dev",
        cors_allowed_origins='["https://one.example.com", "https://two.example.com"]',
    )
    assert json_cfg.cors_allowed_origins == [
        "https://one.example.com",
        "https://two.example.com",
    ]


def test_cors_headers_echoed_on_normal_and_unhandled_500_responses(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    allowed = "https://portal.uds.example"
    disallowed = "https://evil.example"

    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET_KEY", "xK9pQ2vL7mR4wT8yB3nF6jH1cD5sA0zE99")
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", f"{allowed}, https://ops.uds.example")
    get_settings.cache_clear()
    try:
        app = create_app()

        @app.get("/_test/boom")
        def _boom() -> dict[str, str]:
            raise RuntimeError("sensitive internal traceback detail")

        with TestClient(app, raise_server_exceptions=False) as client:
            # Normal response with allowed origin
            ok_resp = client.get("/health", headers={"Origin": allowed})
            assert ok_resp.status_code == 200
            assert ok_resp.headers.get("access-control-allow-origin") == allowed
            assert ok_resp.headers.get("access-control-allow-credentials") == "true"

            # Normal response with disallowed origin
            bad_origin_resp = client.get("/health", headers={"Origin": disallowed})
            assert bad_origin_resp.status_code == 200
            assert "access-control-allow-origin" not in bad_origin_resp.headers

            # Unhandled 500 with allowed origin: clean JSON + preserved CORS headers
            err_resp = client.get("/_test/boom", headers={"Origin": allowed})
            assert err_resp.status_code == 500
            assert err_resp.json() == {"detail": "Internal server error"}
            assert "sensitive internal" not in err_resp.text
            assert err_resp.headers.get("access-control-allow-origin") == allowed
            assert err_resp.headers.get("access-control-allow-credentials") == "true"
            assert "Origin" in err_resp.headers.get("vary", "")

            # Unhandled 500 with disallowed origin: clean JSON, no CORS allow-origin header
            err_disallowed = client.get("/_test/boom", headers={"Origin": disallowed})
            assert err_disallowed.status_code == 500
            assert err_disallowed.json() == {"detail": "Internal server error"}
            assert "access-control-allow-origin" not in err_disallowed.headers
    finally:
        get_settings.cache_clear()
