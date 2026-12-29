"""Unit tests for key normalization, Excel importer, duplicates, reassignment, and warnings."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.models import AuditLog, Scheme, SchemeAssignment, User
from app.importer.normalizer import compute_sha256, normalize_key_part
from app.importer.service import ImportLockError, acquire_commit_lock, release_commit_lock, run_import
from app.stages.state_machine import early_close_scheme
from tests.conftest import FIXTURES_XLSX_DIR


def test_key_normalization_preserves_leading_zeros_and_strips_apostrophe() -> None:
    assert normalize_key_part("'040") == "040"
    assert normalize_key_part(" 040 ") == "040"
    assert normalize_key_part("''040") == "040"
    assert normalize_key_part(40) == "40"
    assert normalize_key_part(40.0) == "40"
    assert normalize_key_part("'040") != normalize_key_part("40")
    assert normalize_key_part(None) == ""


def test_dry_run_preview_does_not_mutate_schemes(db_session) -> None:
    actor = db_session.scalar(select(User).where(User.username == "import_op"))
    data = (FIXTURES_XLSX_DIR / "valid.xlsx").read_bytes()

    preview = run_import(db_session, file_name="valid.xlsx", file_bytes=data, actor=actor, dry_run=True)

    assert preview.batch.mode == "DRY_RUN"
    assert preview.batch.status == "PREVIEWED"
    assert preview.batch.file_sha256 == compute_sha256(data)
    assert preview.batch.created_count == 4
    assert db_session.scalars(select(Scheme)).all() == []


def test_valid_commit_distinguishes_040_and_40(db_session) -> None:
    actor = db_session.scalar(select(User).where(User.username == "import_op"))
    data = (FIXTURES_XLSX_DIR / "valid.xlsx").read_bytes()

    result = run_import(db_session, file_name="valid.xlsx", file_bytes=data, actor=actor, dry_run=False)
    assert result.batch.created_count == 4
    assert result.batch.rejected_count == 0

    schemes = db_session.scalars(select(Scheme).where(Scheme.scheme_type == "801")).all()
    scheme_nos = {s.scheme_no for s in schemes}
    assert {"040", "40"}.issubset(scheme_nos)

    # Re-running same file detects duplicate file hash and classifies rows UNCHANGED
    second = run_import(db_session, file_name="valid.xlsx", file_bytes=data, actor=actor, dry_run=True)
    assert second.duplicate_file_hash is True
    assert second.batch.unchanged_count == 4


def test_dupes_and_unknown_scheme_type_rejected(db_session) -> None:
    actor = db_session.scalar(select(User).where(User.username == "import_op"))
    data = (FIXTURES_XLSX_DIR / "dupes.xlsx").read_bytes()

    result = run_import(db_session, file_name="dupes.xlsx", file_bytes=data, actor=actor, dry_run=True)
    assert result.batch.created_count == 1
    assert result.batch.rejected_count == 2

    all_errors = [err for row in result.rows for err in row.errors]
    assert "duplicate key in file" in all_errors
    assert "unknown scheme type" in all_errors


def test_reassignment_closes_prior_assignment_and_restarts_stages(db_session) -> None:
    actor = db_session.scalar(select(User).where(User.username == "import_op"))
    run_import(
        db_session,
        file_name="valid.xlsx",
        file_bytes=(FIXTURES_XLSX_DIR / "valid.xlsx").read_bytes(),
        actor=actor,
        dry_run=False,
    )

    # A -> B via reassign.xlsx
    reassign_res = run_import(
        db_session,
        file_name="reassign.xlsx",
        file_bytes=(FIXTURES_XLSX_DIR / "reassign.xlsx").read_bytes(),
        actor=actor,
        dry_run=False,
    )
    assert reassign_res.batch.reassigned_count == 1

    scheme = db_session.scalar(
        select(Scheme).where(Scheme.scheme_no == "040", Scheme.scheme_type == "801")
    )
    assignments = db_session.scalars(
        select(SchemeAssignment)
        .where(SchemeAssignment.scheme_id == scheme.id)
        .order_by(SchemeAssignment.assignment_seq)
    ).all()
    assert len(assignments) == 2
    assert assignments[0].status == "CLOSED"
    assert assignments[0].is_read_only is True
    assert assignments[0].contractor_code == "C-ALPHA"
    assert assignments[1].status == "OPEN"
    assert assignments[1].is_read_only is False
    assert assignments[1].contractor_code == "C-BETA"
    assert len(assignments[1].stages) > 0
    assert all(s.status == "NOT_STARTED" for s in assignments[1].stages)

    # B -> A again creates 3rd assignment
    run_import(
        db_session,
        file_name="valid.xlsx",
        file_bytes=(FIXTURES_XLSX_DIR / "valid.xlsx").read_bytes(),
        actor=actor,
        dry_run=False,
    )
    assignments_after = db_session.scalars(
        select(SchemeAssignment)
        .where(SchemeAssignment.scheme_id == scheme.id)
        .order_by(SchemeAssignment.assignment_seq)
    ).all()
    assert len(assignments_after) == 3
    assert [a.status for a in assignments_after] == ["CLOSED", "CLOSED", "OPEN"]


def test_closed_and_cancelled_warnings(db_session) -> None:
    import_op = db_session.scalar(select(User).where(User.username == "import_op"))
    sup = db_session.scalar(select(User).where(User.username == "client_sup"))

    run_import(
        db_session,
        file_name="valid.xlsx",
        file_bytes=(FIXTURES_XLSX_DIR / "valid.xlsx").read_bytes(),
        actor=import_op,
        dry_run=False,
    )

    scheme_040 = db_session.scalar(
        select(Scheme).where(Scheme.scheme_no == "040", Scheme.scheme_type == "801")
    )
    early_close_scheme(db_session, scheme_id=scheme_040.id, actor=sup, reason="Closed early for test")

    res = run_import(
        db_session,
        file_name="closed_cancelled.xlsx",
        file_bytes=(FIXTURES_XLSX_DIR / "closed_cancelled.xlsx").read_bytes(),
        actor=import_op,
        dry_run=False,
    )
    warnings = [w for r in res.rows for w in r.warnings]
    assert "contractor changed on closed scheme" in warnings
    assert "Cancelled / closed in UDS" in warnings

    scheme_1001 = db_session.scalar(
        select(Scheme).where(Scheme.scheme_no == "1001", Scheme.scheme_type == "802")
    )
    assert scheme_1001.lifecycle_status == "CANCELLED"


def test_import_commit_lock_blocks_concurrent_operator(db_session) -> None:
    admin = db_session.scalar(select(User).where(User.username == "admin"))
    import_op = db_session.scalar(select(User).where(User.username == "import_op"))

    acquire_commit_lock(db_session, admin)
    try:
        with pytest.raises(ImportLockError):
            run_import(
                db_session,
                file_name="valid.xlsx",
                file_bytes=(FIXTURES_XLSX_DIR / "valid.xlsx").read_bytes(),
                actor=import_op,
                dry_run=False,
            )
    finally:
        release_commit_lock(db_session, admin)
