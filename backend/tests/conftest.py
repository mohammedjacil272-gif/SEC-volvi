"""Pytest fixtures for Phase 1 unit, API, and PostgreSQL integration tests."""

from __future__ import annotations

from collections.abc import Generator
import os
from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.auth import reset_login_rate_limiter
from app.core.config import get_settings
from app.db.base import Base
from app.db import models  # noqa: F401
from app.db.session import get_db
from app.main import create_app
from app.seeds.seed_data import seed_all

FIXTURES_XLSX_DIR = Path(__file__).resolve().parents[2] / "fixtures" / "xlsx"
DEFAULT_SEED_PASSWORD = get_settings().seed_default_password


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Provide a clean, seeded in-memory SQLite database per test."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _enable_fk(dbapi_conn, _connection_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    db = SessionLocal()
    try:
        seed_all(db)
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(engine)
        engine.dispose()


@pytest.fixture()
def api_client(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient wired to the isolated seeded test database."""
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-key-for-pytest-only-32bytes!")
    monkeypatch.setenv("APP_ENV", "test")
    get_settings.cache_clear()
    reset_login_rate_limiter()

    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()
    reset_login_rate_limiter()
    get_settings.cache_clear()


@pytest.fixture()
def login_headers(api_client: TestClient):
    """Helper fixture returning Bearer Authorization headers for a seeded username."""
    def _login(username: str, password: str | None = None) -> dict[str, str]:
        resp = api_client.post(
            "/auth/login",
            json={"username": username, "password": password or DEFAULT_SEED_PASSWORD},
        )
        assert resp.status_code == 200, f"Login failed for {username}: {resp.text}"
        token = resp.json()["access_token"]
        return {"Authorization": f"Bearer {token}"}

    return _login
