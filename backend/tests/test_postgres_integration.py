"""Live PostgreSQL 16 integration tests for triggers, constraints, and partial indexes."""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError, IntegrityError, ProgrammingError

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


@pytest.mark.postgres
def test_postgres_composite_key_normalization_constraints() -> None:
    pg_url = _get_pg_url()
    if not pg_url:
        pytest.skip("Set DATABASE_URL or TEST_POSTGRES_URL to a PostgreSQL URL to run")

    engine = create_engine(pg_url, future=True)
    try:
        with engine.connect() as conn:
            trans = conn.begin()
            now = utc_now_minute()
            try:
                conn.execute(
                    text(
                        """
                        INSERT INTO scheme_type (
                            id, code, name, standard_days, is_temporary_template, is_active, created_at, updated_at
                        ) VALUES (:id, '801', 'Test 801', 25, true, true, :now, :now)
                        ON CONFLICT (code) DO NOTHING
                        """
                    ),
                    {"id": uuid.uuid4(), "now": now},
                )
                # "040" and "40" are distinct text keys
                conn.execute(
                    text(
                        """
                        INSERT INTO scheme (
                            id, scheme_no, scheme_type, lifecycle_status, created_at, updated_at
                        ) VALUES (:id1, '040', '801', 'OPEN', :now, :now),
                                 (:id2, '40', '801', 'OPEN', :now, :now)
                        """
                    ),
                    {"id1": uuid.uuid4(), "id2": uuid.uuid4(), "now": now},
                )

                # Leading apostrophe or whitespace must be blocked by ck_scheme_no_normalized
                for bad_no in ("'040", " 040", "040 "):
                    sp = conn.begin_nested()
                    with pytest.raises((IntegrityError, ProgrammingError)) as exc_info:
                        conn.execute(
                            text(
                                """
                                INSERT INTO scheme (
                                    id, scheme_no, scheme_type, lifecycle_status, created_at, updated_at
                                ) VALUES (:id, :scheme_no, '801', 'OPEN', :now, :now)
                                """
                            ),
                            {"id": uuid.uuid4(), "scheme_no": bad_no, "now": now},
                        )
                    orig = exc_info.value.orig
                    sqlstate = getattr(orig, "pgcode", None) or getattr(orig, "sqlstate", None)
                    if sqlstate is None and getattr(orig, "args", None):
                        first_arg = orig.args[0]
                        if isinstance(first_arg, dict):
                            sqlstate = first_arg.get("C")
                    if sqlstate is not None:
                        assert sqlstate == "23514"
                    sp.rollback()
            finally:
                trans.rollback()
    finally:
        engine.dispose()


@pytest.mark.postgres
def test_postgres_fr4_metric_views_interval_union_and_overdue() -> None:
    pg_url = _get_pg_url()
    if not pg_url:
        pytest.skip("Set DATABASE_URL or TEST_POSTGRES_URL to a PostgreSQL URL to run")

    engine = create_engine(pg_url, future=True)
    try:
        with engine.connect() as conn:
            trans = conn.begin()
            scheme_id = uuid.uuid4()
            asgn_id = uuid.uuid4()
            t0 = datetime(2026, 11, 1, 8, 0, tzinfo=timezone.utc)
            try:
                conn.execute(
                    text(
                        """
                        INSERT INTO scheme_type (
                            id, code, name, standard_days, is_temporary_template, is_active, created_at, updated_at
                        ) VALUES (:id, '902', 'Test 902', 10, true, true, :now, :now)
                        ON CONFLICT (code) DO UPDATE SET standard_days = 10
                        """
                    ),
                    {"id": uuid.uuid4(), "now": t0},
                )
                conn.execute(
                    text(
                        """
                        INSERT INTO scheme (
                            id, scheme_no, scheme_type, lifecycle_status, closed_at, created_at, updated_at
                        ) VALUES (:id, 'PG-FR4-001', '902', 'CLOSED', :closed_at, :t0, :t0)
                        """
                    ),
                    {"id": scheme_id, "closed_at": t0 + timedelta(days=12), "t0": t0},
                )
                conn.execute(
                    text(
                        """
                        INSERT INTO scheme_assignment (
                            id, scheme_id, contractor_code, contractor_name,
                            assignment_seq, status, is_read_only, assigned_at, closed_at, close_reason
                        ) VALUES (
                            :id, :scheme_id, 'C-ALPHA', 'Alpha',
                            1, 'CLOSED', true, :t0, :closed_at, 'AUTO_CLOSE'
                        )
                        """
                    ),
                    {"id": asgn_id, "scheme_id": scheme_id, "t0": t0, "closed_at": t0 + timedelta(days=12)},
                )
                # Parallel overlapping stages:
                # S26: day 0..7 (7d), S04: day 2..10 (8d) -> union [0,10] = 10d active, 15d effort
                # Idle gap: day 10..12 (2d) when assignment closed at day 12
                # Also S01: 5h same-day? No, let's keep exact 10d active, 15d effort, 2d idle, 12d lifecycle
                # Plus check minute precision on S26 (7d, standard_days=5 -> overdue by 2d)
                conn.execute(
                    text(
                        """
                        INSERT INTO scheme_stage (
                            id, assignment_id, stage_code, stage_name, sequence_order,
                            parallel_group, standard_days, is_mandatory, is_inserted, is_removed,
                            status, started_at, ended_at, created_at, updated_at
                        ) VALUES
                        (:id1, :asgn_id, 'S26', 'Stage 26', 1, 'P1', 5, true, false, false, 'COMPLETED', :s1, :e1, :t0, :t0),
                        (:id2, :asgn_id, 'S04', 'Stage 04', 1, 'P1', 10, true, false, false, 'COMPLETED', :s2, :e2, :t0, :t0)
                        """
                    ),
                    {
                        "id1": uuid.uuid4(),
                        "id2": uuid.uuid4(),
                        "asgn_id": asgn_id,
                        "s1": t0,
                        "e1": t0 + timedelta(days=7),
                        "s2": t0 + timedelta(days=2),
                        "e2": t0 + timedelta(days=10),
                        "t0": t0,
                    },
                )

                stage_rows = conn.execute(
                    text(
                        """
                        SELECT stage_code, duration_minutes, duration_formatted, is_overdue, overdue_days
                        FROM v_scheme_stage_metrics
                        WHERE assignment_id = :asgn_id
                        ORDER BY stage_code
                        """
                    ),
                    {"asgn_id": asgn_id},
                ).mappings().all()
                assert len(stage_rows) == 2
                by_code = {r["stage_code"]: r for r in stage_rows}
                assert by_code["S04"]["duration_minutes"] == 8 * 1440
                assert by_code["S04"]["duration_formatted"] == "8 d 0 h"
                assert by_code["S04"]["is_overdue"] is False
                assert by_code["S26"]["duration_minutes"] == 7 * 1440
                assert by_code["S26"]["is_overdue"] is True
                assert by_code["S26"]["overdue_days"] == 2

                scheme_row = conn.execute(
                    text(
                        """
                        SELECT active_minutes, idle_minutes, lifecycle_minutes, effort_minutes,
                               active_formatted, idle_formatted, lifecycle_formatted, effort_formatted,
                               is_overdue, overdue_days, evaluated_at
                        FROM v_scheme_metrics
                        WHERE assignment_id = :asgn_id
                        """
                    ),
                    {"asgn_id": asgn_id},
                ).mappings().one()
                assert scheme_row["active_minutes"] == 10 * 1440
                assert scheme_row["idle_minutes"] == 2 * 1440
                assert scheme_row["lifecycle_minutes"] == 12 * 1440
                assert scheme_row["effort_minutes"] == 15 * 1440
                assert scheme_row["lifecycle_minutes"] == scheme_row["active_minutes"] + scheme_row["idle_minutes"]
                assert scheme_row["active_formatted"] == "10 d 0 h"
                assert scheme_row["idle_formatted"] == "2 d 0 h"
                assert scheme_row["lifecycle_formatted"] == "12 d 0 h"
                assert scheme_row["effort_formatted"] == "15 d 0 h"
                assert scheme_row["is_overdue"] is True
                assert scheme_row["overdue_days"] == 2
                assert scheme_row["evaluated_at"] is not None
            finally:
                trans.rollback()
    finally:
        engine.dispose()
