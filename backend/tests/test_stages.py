"""Unit tests for stage state machine, parallel gating, isolation, FR-6, and CON-05."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import pytest
from sqlalchemy import select

from app.core.time_utils import utc_now_minute
from app.db.models import Scheme, SchemeAssignment, SchemeStage, User
from app.importer.service import run_import
from app.stages.state_machine import (
    StageTransitionError,
    create_correction_request,
    early_close_scheme,
    end_and_next_stage,
    end_stage,
    insert_stage,
    remove_stage,
    review_correction_request,
    start_stage,
)
from tests.conftest import FIXTURES_XLSX_DIR


def _setup_040_scheme(db_session) -> tuple[Scheme, SchemeAssignment, dict[str, SchemeStage]]:
    import_op = db_session.scalar(select(User).where(User.username == "import_op"))
    run_import(
        db_session,
        file_name="valid.xlsx",
        file_bytes=(FIXTURES_XLSX_DIR / "valid.xlsx").read_bytes(),
        actor=import_op,
        dry_run=False,
    )
    scheme = db_session.scalar(
        select(Scheme).where(Scheme.scheme_no == "040", Scheme.scheme_type == "801")
    )
    assignment = db_session.scalar(
        select(SchemeAssignment).where(
            SchemeAssignment.scheme_id == scheme.id, SchemeAssignment.status == "OPEN"
        )
    )
    stages = {
        s.stage_code: s
        for s in db_session.scalars(
            select(SchemeStage).where(SchemeStage.assignment_id == assignment.id)
        ).all()
    }
    return scheme, assignment, stages


def test_cross_contractor_isolation_403(db_session) -> None:
    _, _, stages = _setup_040_scheme(db_session)
    contractor_b = db_session.scalar(select(User).where(User.username == "contractor_b_user"))

    with pytest.raises(PermissionError):
        start_stage(db_session, scheme_stage_id=stages["S01"].id, actor=contractor_b)


def test_server_clock_ignores_client_timestamp_ac19(db_session) -> None:
    _, _, stages = _setup_040_scheme(db_session)
    contractor_a = db_session.scalar(select(User).where(User.username == "contractor_a_user"))

    bogus_client_ts = datetime(2020, 1, 1, 0, 0, tzinfo=timezone.utc)
    before = utc_now_minute()
    started = start_stage(
        db_session,
        scheme_stage_id=stages["S01"].id,
        actor=contractor_a,
        client_timestamp=bogus_client_ts,
    )
    after = utc_now_minute()

    assert started.started_at is not None
    assert started.started_at != bogus_client_ts
    assert before <= started.started_at <= after


def test_parallel_step_gating_and_end_and_next(db_session) -> None:
    _, _, stages = _setup_040_scheme(db_session)
    contractor_a = db_session.scalar(select(User).where(User.username == "contractor_a_user"))

    # Cannot jump ahead to S02 before S01 completes
    with pytest.raises(StageTransitionError):
        start_stage(db_session, scheme_stage_id=stages["S02"].id, actor=contractor_a)

    # S01 -> end_and_next -> S02 -> end_and_next -> S05 -> end_and_next -> S06 & S07 (parallel!)
    start_stage(db_session, scheme_stage_id=stages["S01"].id, actor=contractor_a)
    _, next_after_s01, _ = end_and_next_stage(
        db_session, scheme_stage_id=stages["S01"].id, actor=contractor_a
    )
    assert [s.stage_code for s in next_after_s01] == ["S02"]

    _, next_after_s02, _ = end_and_next_stage(
        db_session, scheme_stage_id=stages["S02"].id, actor=contractor_a
    )
    assert [s.stage_code for s in next_after_s02] == ["S05"]

    _, next_after_s05, _ = end_and_next_stage(
        db_session, scheme_stage_id=stages["S05"].id, actor=contractor_a
    )
    assert sorted(s.stage_code for s in next_after_s05) == ["S06", "S07"]

    # S10 (seq 5) is gated until BOTH S06 and S07 (seq 4) complete
    end_stage(db_session, scheme_stage_id=stages["S06"].id, actor=contractor_a)
    with pytest.raises(StageTransitionError):
        start_stage(db_session, scheme_stage_id=stages["S10"].id, actor=contractor_a)

    end_stage(db_session, scheme_stage_id=stages["S07"].id, actor=contractor_a)
    s10 = start_stage(db_session, scheme_stage_id=stages["S10"].id, actor=contractor_a)
    assert s10.status == "IN_PROGRESS"


def test_insert_and_remove_stage_con07_con08(db_session) -> None:
    _, assignment, stages = _setup_040_scheme(db_session)
    contractor_a = db_session.scalar(select(User).where(User.username == "contractor_a_user"))

    # Insert optional stage S08
    inserted = insert_stage(
        db_session,
        assignment_id=assignment.id,
        stage_code="S08",
        sequence_order=4,
        actor=contractor_a,
    )
    assert inserted.is_inserted is True
    assert inserted.is_mandatory is False

    # Removing mandatory stage without override fails
    with pytest.raises(StageTransitionError):
        remove_stage(db_session, scheme_stage_id=stages["S02"].id, actor=contractor_a)

    # Removing non-mandatory NOT_STARTED stage succeeds
    removed = remove_stage(db_session, scheme_stage_id=inserted.id, actor=contractor_a)
    assert removed.is_removed is True
    assert removed.status == "SKIPPED"


def test_auto_close_and_early_close_and_correction_request(db_session) -> None:
    scheme, assignment, stages = _setup_040_scheme(db_session)
    contractor_a = db_session.scalar(select(User).where(User.username == "contractor_a_user"))
    client_sup = db_session.scalar(select(User).where(User.username == "client_sup"))

    # Start and complete S01, then submit a correction request (CON-05)
    start_stage(db_session, scheme_stage_id=stages["S01"].id, actor=contractor_a)
    end_stage(db_session, scheme_stage_id=stages["S01"].id, actor=contractor_a)

    new_start = datetime.now(timezone.utc).replace(second=0, microsecond=0) - timedelta(days=2)
    req = create_correction_request(
        db_session,
        scheme_stage_id=stages["S01"].id,
        actor=contractor_a,
        request_type="TIMESTAMP_CORRECTION",
        reason="Forgot to click start on site",
        proposed_started_at=new_start,
    )
    reviewed = review_correction_request(
        db_session,
        correction_request_id=req.id,
        reviewer=client_sup,
        approve=True,
        review_notes="Verified with site log",
    )
    assert reviewed.status == "APPROVED"
    assert stages["S01"].started_at.replace(tzinfo=timezone.utc) == new_start

    # Early close (CLS-02)
    closed = early_close_scheme(
        db_session,
        scheme_id=scheme.id,
        actor=client_sup,
        reason="Client requested early close",
    )
    assert closed.lifecycle_status == "CLOSED"
    assert assignment.is_read_only is True

    # Auto-close (CLS-01) on scheme 2001 (440)
    scheme_2001 = db_session.scalar(
        select(Scheme).where(Scheme.scheme_no == "2001", Scheme.scheme_type == "440")
    )
    assign_2001 = db_session.scalar(
        select(SchemeAssignment).where(SchemeAssignment.scheme_id == scheme_2001.id)
    )
    ordered_stages = sorted(assign_2001.stages, key=lambda s: s.sequence_order)
    auto_closed = False
    for st in ordered_stages:
        start_stage(db_session, scheme_stage_id=st.id, actor=contractor_a)
        _, auto_closed = end_stage(db_session, scheme_stage_id=st.id, actor=contractor_a)
    assert auto_closed is True
    assert scheme_2001.lifecycle_status == "CLOSED"


def test_cls02_early_close_contractor_supervisor_rbac(db_session) -> None:
    from app.db.models import AuditLog

    scheme, assignment, _ = _setup_040_scheme(db_session)
    contractor_a_sup = db_session.scalar(
        select(User).where(User.username == "contractor_a_sup")
    )
    contractor_a_user = db_session.scalar(
        select(User).where(User.username == "contractor_a_user")
    )
    viewer = db_session.scalar(select(User).where(User.username == "viewer"))
    import_op = db_session.scalar(select(User).where(User.username == "import_op"))

    # Non-supervisor roles are rejected
    for actor in (contractor_a_user, viewer, import_op):
        with pytest.raises(PermissionError):
            early_close_scheme(
                db_session,
                scheme_id=scheme.id,
                actor=actor,
                reason="Unauthorized attempt",
            )

    # Same-company CONTRACTOR_SUPERVISOR can early-close
    closed = early_close_scheme(
        db_session,
        scheme_id=scheme.id,
        actor=contractor_a_sup,
        reason="Site access revoked by municipality",
    )
    assert closed.lifecycle_status == "CLOSED"
    assert closed.closed_reason == "Site access revoked by municipality"
    assert closed.closed_by_user_id == contractor_a_sup.id
    assert assignment.is_read_only is True
    db_session.flush()
    audit = db_session.scalar(
        select(AuditLog).where(
            AuditLog.scheme_id == scheme.id,
            AuditLog.action == "SCHEME_EARLY_CLOSED",
        )
    )
    assert audit is not None
    assert audit.actor_username == "contractor_a_sup"
    assert audit.details["reason"] == "Site access revoked by municipality"

    # Cross-company CONTRACTOR_SUPERVISOR is rejected on an open scheme owned by C-BETA
    scheme_2001 = db_session.scalar(
        select(Scheme).where(Scheme.scheme_no == "2001", Scheme.scheme_type == "440")
    )
    assign_2001 = db_session.scalar(
        select(SchemeAssignment).where(SchemeAssignment.scheme_id == scheme_2001.id)
    )
    from app.db.models import Contractor

    beta = db_session.scalar(select(Contractor).where(Contractor.code == "C-BETA"))
    assign_2001.contractor_id = beta.id
    assign_2001.contractor_code = beta.code
    assign_2001.contractor_name = beta.name
    db_session.flush()

    with pytest.raises(PermissionError):
        early_close_scheme(
            db_session,
            scheme_id=scheme_2001.id,
            actor=contractor_a_sup,
            reason="Cross-company attempt",
        )
    assert scheme_2001.lifecycle_status == "OPEN"
