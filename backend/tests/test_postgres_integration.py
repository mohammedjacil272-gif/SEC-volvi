"""Live PostgreSQL 16 integration tests for triggers, constraints, and partial indexes."""

from __future__ import annotations

import os
import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError, IntegrityError

from app.core.time_utils import utc_now_minute


def _get_pg_url() -> str | None:
    url = os.getenv("TEST_POSTGRES_URL") or os.getenv("DATABASE_URL")
    if url and url.startswith("postgresql"):
        return url
    return None


@pytest.mark.postgres
def test_postgres_audit_log_trigger_blocks_update_and_delete() -> None:
    pg_url = _get_pg_url()
    if not pg_url:
        pytest.skip("Set DATABASE_URL or TEST_POSTGRES_URL to a PostgreSQL URL to run")

    engine = create_engine(pg_url, future=True)
    try:
        with engine.connect() as conn:
            trans = conn.begin()
            audit_id = uuid.uuid4()
            try:
                conn.execute(
                    text(
                        """
                        INSERT INTO audit_log (
                            id, occurred_at, actor_username, actor_role,
                            action, entity_type, entity_id, details
                        ) VALUES (
                            :id, :occurred_at, 'pg_test', 'SYSTEM',
                            'PG_TRIGGER_TEST', 'test', '1', '{}'::json
                        )
                        """
                    ),
                    {"id": audit_id, "occurred_at": utc_now_minute()},
                )

                with pytest.raises(DBAPIError, match="append-only"):
                    conn.execute(
                        text("UPDATE audit_log SET action = 'TAMPERED' WHERE id = :id"),
                        {"id": audit_id},
                    )
                trans.rollback()

                trans = conn.begin()
                conn.execute(
                    text(
                        """
                        INSERT INTO audit_log (
                            id, occurred_at, actor_username, actor_role,
                            action, entity_type, entity_id, details
                        ) VALUES (
                            :id, :occurred_at, 'pg_test', 'SYSTEM',
                            'PG_TRIGGER_TEST', 'test', '1', '{}'::json
                        )
                        """
                    ),
                    {"id": audit_id, "occurred_at": utc_now_minute()},
                )
                with pytest.raises(DBAPIError, match="append-only"):
                    conn.execute(
                        text("DELETE FROM audit_log WHERE id = :id"),
                        {"id": audit_id},
                    )
            finally:
                if trans.is_active:
                    trans.rollback()
    finally:
        engine.dispose()


@pytest.mark.postgres
def test_postgres_partial_unique_index_and_scheme_composite_key() -> None:
    pg_url = _get_pg_url()
    if not pg_url:
        pytest.skip("Set DATABASE_URL or TEST_POSTGRES_URL to a PostgreSQL URL to run")

    engine = create_engine(pg_url, future=True)
    try:
        with engine.connect() as conn:
            trans = conn.begin()
            scheme_id = uuid.uuid4()
            now = utc_now_minute()
            try:
                conn.execute(
                    text(
                        """
                        INSERT INTO scheme_type (
                            id, code, name, is_temporary_template, is_active, created_at, updated_at
                        ) VALUES (:id, '801', 'Test Scheme Type 801', true, true, :now, :now)
                        ON CONFLICT (code) DO NOTHING
                        """
                    ),
                    {"id": uuid.uuid4(), "now": now},
                )
                conn.execute(
                    text(
                        """
                        INSERT INTO scheme (
                            id, scheme_no, scheme_type, lifecycle_status, created_at, updated_at
                        ) VALUES (:id, 'PG-TEST-040', '801', 'OPEN', :now, :now)
                        """
                    ),
                    {"id": scheme_id, "now": now},
                )
                # Duplicate composite key (scheme_no, scheme_type) must fail
                savepoint = conn.begin_nested()
                with pytest.raises(IntegrityError):
                    conn.execute(
                        text(
                            """
                            INSERT INTO scheme (
                                id, scheme_no, scheme_type, lifecycle_status, created_at, updated_at
                            ) VALUES (:id, 'PG-TEST-040', '801', 'OPEN', :now, :now)
                            """
                        ),
                        {"id": uuid.uuid4(), "now": now},
                    )
                savepoint.rollback()

                # First OPEN assignment succeeds
                conn.execute(
                    text(
                        """
                        INSERT INTO scheme_assignment (
                            id, scheme_id, contractor_code, contractor_name,
                            assignment_seq, status, is_read_only, assigned_at
                        ) VALUES (
                            :id, :scheme_id, 'C-ALPHA', 'Alpha',
                            1, 'OPEN', false, :now
                        )
                        """
                    ),
                    {"id": uuid.uuid4(), "scheme_id": scheme_id, "now": now},
                )
                # Second OPEN assignment for same scheme must fail partial unique index
                savepoint2 = conn.begin_nested()
                with pytest.raises(IntegrityError):
                    conn.execute(
                        text(
                            """
                            INSERT INTO scheme_assignment (
                                id, scheme_id, contractor_code, contractor_name,
                                assignment_seq, status, is_read_only, assigned_at
                            ) VALUES (
                                :id, :scheme_id, 'C-BETA', 'Beta',
                                2, 'OPEN', false, :now
                            )
                            """
                        ),
                        {"id": uuid.uuid4(), "scheme_id": scheme_id, "now": now},
                    )
                savepoint2.rollback()
            finally:
                trans.rollback()
    finally:
        engine.dispose()
