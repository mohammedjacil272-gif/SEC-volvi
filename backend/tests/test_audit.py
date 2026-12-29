"""Unit tests for append-only audit_log writer and migration immutability trigger."""

from __future__ import annotations

from pathlib import Path
from sqlalchemy import select

from app.audit.writer import record_audit_event
from app.db.models import AuditLog, User


def test_audit_writer_appends_entry(db_session) -> None:
    actor = db_session.scalar(select(User).where(User.username == "admin"))
    entry = record_audit_event(
        db_session,
        action="TEST_EVENT",
        entity_type="system_setting",
        entity_id="display_timezone",
        actor=actor,
        details={"value": "Asia/Riyadh"},
    )
    db_session.commit()

    persisted = db_session.get(AuditLog, entry.id)
    assert persisted is not None
    assert persisted.actor_username == "admin"
    assert persisted.action == "TEST_EVENT"


def test_migration_defines_postgres_audit_immutability_trigger() -> None:
    migration_file = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "20261229_0001_initial_phase1_schema.py"
    )
    sql_text = migration_file.read_text(encoding="utf-8")
    assert "CREATE TRIGGER trg_audit_log_immutable" in sql_text
    assert "BEFORE UPDATE OR DELETE ON audit_log" in sql_text
    assert "prevent_audit_log_mutation" in sql_text
