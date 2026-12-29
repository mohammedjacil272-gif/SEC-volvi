"""Pytest fixtures for Phase 1 unit tests."""

from __future__ import annotations

from pathlib import Path
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.db.base import Base
from app.db import models  # noqa: F401
from app.seeds.seed_data import seed_all

FIXTURES_XLSX_DIR = Path(__file__).resolve().parents[2] / "fixtures" / "xlsx"


@pytest.fixture()
def db_session() -> Session:
    """Provide a clean, seeded in-memory SQLite database per test."""
    engine = create_engine("sqlite:///:memory:", future=True)

    @event.listens_for(engine, "connect")
    def _enable_fk(dbapi_conn, _connection_record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    db = SessionLocal()
    try:
        seed_all(db)
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(engine)
        engine.dispose()
