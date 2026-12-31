"""Server-clock-only stage state machine, parallel gating, FR-6 closing, and CON-05."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.audit.writer import record_audit_event
from app.core.security import UserRole, assert_contractor_scope
from app.core.time_utils import ensure_utc, utc_now_minute
from app.db.models import (
    CorrectionRequest,
    Scheme,
    SchemeAssignment,
    SchemeStage,
    Stage,
    User,
)


class StageTransitionError(ValueError):
    """Raised when a stage transition violates state-machine or gating rules."""


def _assert_assignment_mutable(assignment: SchemeAssignment, scheme: Scheme, actor: User) -> None:
    assert_contractor_scope(actor.role, actor.contractor_id, assignment.contractor_id)
    if actor.role == UserRole.VIEWER:
        raise PermissionError("Forbidden: Viewer cannot mutate stages")
    if scheme.lifecycle_status in ("CLOSED", "CANCELLED"):
        raise StageTransitionError(f"Scheme is {scheme.lifecycle_status}; stages are read-only")
    if assignment.is_read_only or assignment.status != "OPEN":
        raise StageTransitionError("Assignment is closed and read-only")


def _get_assignment_stages(db: Session, assignment_id: uuid.UUID) -> list[SchemeStage]:
    return list(
        db.scalars(
            select(SchemeStage)
            .where(SchemeStage.assignment_id == assignment_id)
            .order_by(SchemeStage.sequence_order, SchemeStage.stage_code)
        ).all()
    )


def _check_prior_gating(stages: list[SchemeStage], target: SchemeStage) -> None:
    """Ensure all mandatory non-removed stages with lower sequence_order are COMPLETED/SKIPPED."""
    blockers = [
        s.stage_code
        for s in stages
        if not s.is_removed
        and s.is_mandatory
        and s.sequence_order < target.sequence_order
        and s.status not in ("COMPLETED", "SKIPPED")
    ]
    if blockers:
        raise StageTransitionError(
            f"Cannot start {target.stage_code}: prior mandatory stages incomplete: {', '.join(blockers)}"
        )


def _maybe_auto_close_scheme(
    db: Session,
    scheme: Scheme,
    assignment: SchemeAssignment,
    stages: list[SchemeStage],
    actor: User,
    now: datetime,
) -> bool:
    """CLS-01: Auto-close scheme if all mandatory non-removed stages are COMPLETED."""
    mandatory_stages = [s for s in stages if not s.is_removed and s.is_mandatory]
    if not mandatory_stages:
        return False
    if all(s.status == "COMPLETED" for s in mandatory_stages):
        scheme.lifecycle_status = "CLOSED"
        scheme.closed_at = now
        scheme.closed_reason = "AUTO_ALL_MANDATORY_COMPLETED"
        scheme.closed_by_user_id = actor.id

        assignment.status = "CLOSED"
        assignment.is_read_only = True
        assignment.closed_at = now
        assignment.close_reason = "AUTO_CLOSE"

        record_audit_event(
            db,
            action="SCHEME_AUTO_CLOSED",
            entity_type="scheme",
            entity_id=scheme.id,
            actor=actor,
            scheme_id=scheme.id,
            assignment_id=assignment.id,
            details={"reason": "AUTO_ALL_MANDATORY_COMPLETED"},
            occurred_at=now,
        )
        return True
    return False


def start_stage(
    db: Session,
    *,
    scheme_stage_id: uuid.UUID,
    actor: User,
    client_timestamp: datetime | None = None,  # Explicitly ignored (AC-19)
    notes: str | None = None,
) -> SchemeStage:
    """Start a stage using server UTC clock (ignores client_timestamp)."""
    del client_timestamp  # Server clock is authoritative
    stage = db.get(SchemeStage, scheme_stage_id)
    if stage is None:
        raise StageTransitionError("SchemeStage not found")

    assignment = db.get(SchemeAssignment, stage.assignment_id)
    scheme = db.get(Scheme, assignment.scheme_id)
    _assert_assignment_mutable(assignment, scheme, actor)

    if stage.is_removed:
        raise StageTransitionError("Cannot start a removed stage")
    if stage.status != "NOT_STARTED":
        raise StageTransitionError(f"Stage {stage.stage_code} is already {stage.status}")

    all_stages = _get_assignment_stages(db, assignment.id)
    _check_prior_gating(all_stages, stage)

    now = utc_now_minute()
    stage.status = "IN_PROGRESS"
    stage.started_at = now
    stage.started_by_user_id = actor.id
    if notes is not None:
        stage.notes = notes
    db.flush()

    record_audit_event(
        db,
        action="STAGE_STARTED",
        entity_type="scheme_stage",
        entity_id=stage.id,
        actor=actor,
        scheme_id=scheme.id,
        assignment_id=assignment.id,
        details={"stage_code": stage.stage_code, "started_at": now.isoformat()},
        occurred_at=now,
    )
    return stage


def end_stage(
    db: Session,
    *,
    scheme_stage_id: uuid.UUID,
    actor: User,
    client_timestamp: datetime | None = None,  # Explicitly ignored (AC-19)
    notes: str | None = None,
) -> tuple[SchemeStage, bool]:
    """Complete an IN_PROGRESS stage using server UTC clock. Returns (stage, scheme_auto_closed)."""
    del client_timestamp
    stage = db.get(SchemeStage, scheme_stage_id)
    if stage is None:
        raise StageTransitionError("SchemeStage not found")

    assignment = db.get(SchemeAssignment, stage.assignment_id)
    scheme = db.get(Scheme, assignment.scheme_id)
    _assert_assignment_mutable(assignment, scheme, actor)

    if stage.status != "IN_PROGRESS":
        raise StageTransitionError(
            f"Stage {stage.stage_code} must be IN_PROGRESS to end (current: {stage.status})"
        )

    now = utc_now_minute()
    stage.status = "COMPLETED"
    stage.ended_at = now
    stage.ended_by_user_id = actor.id
    if notes is not None:
        stage.notes = notes
    db.flush()

    record_audit_event(
        db,
        action="STAGE_ENDED",
        entity_type="scheme_stage",
        entity_id=stage.id,
        actor=actor,
        scheme_id=scheme.id,
        assignment_id=assignment.id,
        details={"stage_code": stage.stage_code, "ended_at": now.isoformat()},
        occurred_at=now,
    )

    all_stages = _get_assignment_stages(db, assignment.id)
    auto_closed = _maybe_auto_close_scheme(db, scheme, assignment, all_stages, actor, now)
    return stage, auto_closed


def end_and_next_stage(
    db: Session,
    *,
    scheme_stage_id: uuid.UUID,
    actor: User,
    client_timestamp: datetime | None = None,
    notes: str | None = None,
) -> tuple[SchemeStage, list[SchemeStage], bool]:
    """Complete current stage and auto-start next eligible stage(s) at the next sequence_order."""
    completed, auto_closed = end_stage(
        db,
        scheme_stage_id=scheme_stage_id,
        actor=actor,
        client_timestamp=client_timestamp,
        notes=notes,
    )
    if auto_closed:
        return completed, [], True

    all_stages = _get_assignment_stages(db, completed.assignment_id)
    next_candidates = [
        s
        for s in all_stages
        if not s.is_removed
        and s.status == "NOT_STARTED"
        and s.sequence_order > completed.sequence_order
    ]
    if not next_candidates:
        return completed, [], False

    next_order = min(s.sequence_order for s in next_candidates)
    started_next: list[SchemeStage] = []
    for candidate in next_candidates:
        if candidate.sequence_order == next_order:
            try:
                _check_prior_gating(all_stages, candidate)
            except StageTransitionError:
                continue
            started = start_stage(db, scheme_stage_id=candidate.id, actor=actor)
            started_next.append(started)

    return completed, started_next, False


def insert_stage(
    db: Session,
    *,
    assignment_id: uuid.UUID,
    stage_code: str,
    sequence_order: int,
    actor: User,
    parallel_group: str | None = None,
    standard_days: int | None = None,
    is_mandatory: bool | None = None,
) -> SchemeStage:
    """CON-07: Insert a stage from catalog into an open assignment."""
    assignment = db.get(SchemeAssignment, assignment_id)
    if assignment is None:
        raise StageTransitionError("Assignment not found")
    scheme = db.get(Scheme, assignment.scheme_id)
    _assert_assignment_mutable(assignment, scheme, actor)

    catalog_stage = db.scalar(select(Stage).where(Stage.code == stage_code))
    if catalog_stage is None:
        raise StageTransitionError(f"Unknown stage code: {stage_code}")

    ss = SchemeStage(
        assignment_id=assignment.id,
        stage_id=catalog_stage.id,
        stage_code=catalog_stage.code,
        stage_name=catalog_stage.name,
        sequence_order=sequence_order,
        parallel_group=parallel_group,
        standard_days=(
            standard_days if standard_days is not None else catalog_stage.default_standard_days
        ),
        is_mandatory=(
            is_mandatory if is_mandatory is not None else catalog_stage.default_is_mandatory
        ),
        is_inserted=True,
        status="NOT_STARTED",
    )
    db.add(ss)
    db.flush()

    record_audit_event(
        db,
        action="STAGE_INSERTED",
        entity_type="scheme_stage",
        entity_id=ss.id,
        actor=actor,
        scheme_id=scheme.id,
        assignment_id=assignment.id,
        details={"stage_code": ss.stage_code, "sequence_order": sequence_order},
    )
    return ss


def remove_stage(
    db: Session,
    *,
    scheme_stage_id: uuid.UUID,
    actor: User,
    supervisor_override: bool = False,
) -> SchemeStage:
    """CON-08: Remove a NOT_STARTED non-mandatory stage (or mandatory with supervisor override)."""
    stage = db.get(SchemeStage, scheme_stage_id)
    if stage is None:
        raise StageTransitionError("SchemeStage not found")
    assignment = db.get(SchemeAssignment, stage.assignment_id)
    scheme = db.get(Scheme, assignment.scheme_id)
    _assert_assignment_mutable(assignment, scheme, actor)

    if stage.status != "NOT_STARTED":
        raise StageTransitionError("Only NOT_STARTED stages can be removed")
    if stage.is_mandatory:
        if not supervisor_override or actor.role not in (
            UserRole.ADMIN,
            UserRole.CLIENT_SUPERVISOR,
        ):
            raise StageTransitionError("Cannot remove mandatory stage without supervisor override")

    stage.is_removed = True
    stage.status = "SKIPPED"
    db.flush()

    record_audit_event(
        db,
        action="STAGE_REMOVED",
        entity_type="scheme_stage",
        entity_id=stage.id,
        actor=actor,
        scheme_id=scheme.id,
        assignment_id=assignment.id,
        details={"stage_code": stage.stage_code, "supervisor_override": supervisor_override},
    )
    return stage


def early_close_scheme(
    db: Session,
    *,
    scheme_id: uuid.UUID,
    actor: User,
    reason: str,
    cancel: bool = False,
) -> Scheme:
    """CLS-02..06: Admin, Client Supervisor, or same-contractor Contractor Supervisor early close."""
    if actor.role not in (
        UserRole.ADMIN,
        UserRole.CLIENT_SUPERVISOR,
        UserRole.CONTRACTOR_SUPERVISOR,
    ):
        raise PermissionError(
            "Forbidden: only Admin, Client Supervisor, or owning Contractor Supervisor can early-close"
        )
    if not reason or not reason.strip():
        raise StageTransitionError("Early close requires a non-empty reason")

    scheme = db.get(Scheme, scheme_id)
    if scheme is None:
        raise StageTransitionError("Scheme not found")

    open_assignment = db.scalar(
        select(SchemeAssignment).where(
            SchemeAssignment.scheme_id == scheme.id,
            SchemeAssignment.status == "OPEN",
        )
    )

    if actor.role == UserRole.CONTRACTOR_SUPERVISOR:
        if open_assignment is not None:
            assert_contractor_scope(
                actor.role, actor.contractor_id, open_assignment.contractor_id
            )
        else:
            latest_assignment = db.scalar(
                select(SchemeAssignment)
                .where(SchemeAssignment.scheme_id == scheme.id)
                .order_by(SchemeAssignment.assignment_seq.desc())
            )
            target_contractor_id = (
                latest_assignment.contractor_id if latest_assignment is not None else None
            )
            assert_contractor_scope(actor.role, actor.contractor_id, target_contractor_id)

    if scheme.lifecycle_status in ("CLOSED", "CANCELLED"):
        raise StageTransitionError(f"Scheme is already {scheme.lifecycle_status}")

    now = utc_now_minute()
    scheme.lifecycle_status = "CANCELLED" if cancel else "CLOSED"
    scheme.closed_at = now
    scheme.closed_reason = reason.strip()
    scheme.closed_by_user_id = actor.id

    if open_assignment is not None:
        open_assignment.status = "CLOSED"
        open_assignment.is_read_only = True
        open_assignment.closed_at = now
        open_assignment.close_reason = "EARLY_CANCEL" if cancel else "EARLY_CLOSE"

        for st in _get_assignment_stages(db, open_assignment.id):
            if st.status in ("NOT_STARTED", "IN_PROGRESS"):
                st.status = "CANCELLED"

    db.flush()
    record_audit_event(
        db,
        action="SCHEME_EARLY_CANCELLED" if cancel else "SCHEME_EARLY_CLOSED",
        entity_type="scheme",
        entity_id=scheme.id,
        actor=actor,
        scheme_id=scheme.id,
        assignment_id=open_assignment.id if open_assignment else None,
        details={"reason": scheme.closed_reason},
        occurred_at=now,
    )
    return scheme


def create_correction_request(
    db: Session,
    *,
    scheme_stage_id: uuid.UUID,
    actor: User,
    request_type: str,
    reason: str,
    proposed_started_at: datetime | None = None,
    proposed_ended_at: datetime | None = None,
) -> CorrectionRequest:
    """CON-05: Submit a timestamp/state correction request for supervisor review."""
    stage = db.get(SchemeStage, scheme_stage_id)
    if stage is None:
        raise StageTransitionError("SchemeStage not found")
    assignment = db.get(SchemeAssignment, stage.assignment_id)
    assert_contractor_scope(actor.role, actor.contractor_id, assignment.contractor_id)
    if not reason or not reason.strip():
        raise StageTransitionError("Correction request requires a reason")

    req = CorrectionRequest(
        scheme_id=assignment.scheme_id,
        assignment_id=assignment.id,
        scheme_stage_id=stage.id,
        requested_by_user_id=actor.id,
        request_type=request_type,
        reason=reason.strip(),
        proposed_started_at=(
            ensure_utc(proposed_started_at).replace(second=0, microsecond=0)
            if proposed_started_at
            else None
        ),
        proposed_ended_at=(
            ensure_utc(proposed_ended_at).replace(second=0, microsecond=0)
            if proposed_ended_at
            else None
        ),
        status="PENDING",
    )
    db.add(req)
    db.flush()
    record_audit_event(
        db,
        action="CORRECTION_REQUEST_CREATED",
        entity_type="correction_request",
        entity_id=req.id,
        actor=actor,
        scheme_id=assignment.scheme_id,
        assignment_id=assignment.id,
        details={"request_type": request_type, "reason": req.reason},
    )
    return req


def review_correction_request(
    db: Session,
    *,
    correction_request_id: uuid.UUID,
    reviewer: User,
    approve: bool,
    review_notes: str | None = None,
) -> CorrectionRequest:
    """CON-05: Approve or reject a correction request (Admin / Client Supervisor)."""
    if reviewer.role not in (UserRole.ADMIN, UserRole.CLIENT_SUPERVISOR):
        raise PermissionError("Forbidden: only Admin or Client Supervisor can review corrections")

    req = db.get(CorrectionRequest, correction_request_id)
    if req is None:
        raise StageTransitionError("CorrectionRequest not found")
    if req.status != "PENDING":
        raise StageTransitionError(f"CorrectionRequest is already {req.status}")

    now = utc_now_minute()
    req.status = "APPROVED" if approve else "REJECTED"
    req.reviewed_by_user_id = reviewer.id
    req.reviewed_at = now
    req.review_notes = review_notes

    if approve:
        stage = db.get(SchemeStage, req.scheme_stage_id)
        if req.proposed_started_at is not None:
            stage.started_at = ensure_utc(req.proposed_started_at)
        if req.proposed_ended_at is not None:
            stage.ended_at = ensure_utc(req.proposed_ended_at)
            if stage.status == "IN_PROGRESS":
                stage.status = "COMPLETED"

    db.flush()
    record_audit_event(
        db,
        action="CORRECTION_REQUEST_APPROVED" if approve else "CORRECTION_REQUEST_REJECTED",
        entity_type="correction_request",
        entity_id=req.id,
        actor=reviewer,
        scheme_id=req.scheme_id,
        assignment_id=req.assignment_id,
        details={"review_notes": review_notes},
        occurred_at=now,
    )
    return req
