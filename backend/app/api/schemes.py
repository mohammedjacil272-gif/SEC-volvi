"""FR-2/3/6 scheme endpoints: list, detail (CON-11), metrics, insert-stage, early-close."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import false, func, or_, select
from sqlalchemy.orm import Session, aliased, selectinload

from app.api.deps import get_current_user
from app.api.schemas import (
    EarlyCloseRequest,
    InsertStageRequest,
    SchemeDetailResponse,
    SchemeListResponse,
    SchemeMetricsDetailResponse,
    SchemeStageResponse,
)
from app.api.serializers import (
    build_scheme_list_item,
    compute_stage_breakdown_and_gaps,
    get_current_stage_codes,
    serialize_assignment,
    serialize_audit_entry,
    serialize_correction_request,
    serialize_metrics,
    serialize_stage,
)
from app.core.security import CONTRACTOR_ROLES, assert_contractor_scope
from app.db.models import (
    AuditLog,
    CorrectionRequest,
    Scheme,
    SchemeAssignment,
    User,
)
from app.db.session import get_db
from app.metrics.calculator import compute_assignment_metrics
from app.stages.state_machine import StageTransitionError, early_close_scheme, insert_stage

router = APIRouter(prefix="/schemes", tags=["schemes"])


def _load_scheme_full(db: Session, scheme_id: uuid.UUID) -> Scheme | None:
    return db.scalar(
        select(Scheme)
        .options(
            selectinload(Scheme.assignments).selectinload(SchemeAssignment.stages)
        )
        .where(Scheme.id == scheme_id)
    )


def _latest_assignment(scheme: Scheme) -> SchemeAssignment | None:
    if not scheme.assignments:
        return None
    return max(scheme.assignments, key=lambda a: a.assignment_seq)


def _assert_can_view_scheme(actor: User, scheme: Scheme) -> None:
    if actor.role in CONTRACTOR_ROLES:
        latest = _latest_assignment(scheme)
        target_contractor_id = latest.contractor_id if latest else None
        try:
            assert_contractor_scope(actor.role, actor.contractor_id, target_contractor_id)
        except PermissionError as exc:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.get("", response_model=SchemeListResponse)
def list_schemes(
    scheme_no: str | None = Query(default=None),
    scheme_type: str | None = Query(default=None),
    lifecycle_status: str | None = Query(default=None),
    contractor_code: str | None = Query(default=None),
    current_stage_code: str | None = Query(default=None),
    reassigned_only: bool = Query(default=False),
    search: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SchemeListResponse:
    """List schemes with CON-11 markers, filters, and contractor-scope isolation."""
    max_seq_subq = (
        select(
            SchemeAssignment.scheme_id,
            func.max(SchemeAssignment.assignment_seq).label("max_seq"),
        )
        .group_by(SchemeAssignment.scheme_id)
        .subquery()
    )
    latest_asgn = aliased(SchemeAssignment)

    stmt = (
        select(Scheme)
        .outerjoin(max_seq_subq, max_seq_subq.c.scheme_id == Scheme.id)
        .outerjoin(
            latest_asgn,
            (latest_asgn.scheme_id == Scheme.id)
            & (latest_asgn.assignment_seq == max_seq_subq.c.max_seq),
        )
        .options(
            selectinload(Scheme.assignments).selectinload(SchemeAssignment.stages)
        )
        .order_by(Scheme.updated_at.desc(), Scheme.scheme_no.asc())
    )
    if scheme_no:
        stmt = stmt.where(Scheme.scheme_no == scheme_no.strip())
    if scheme_type:
        stmt = stmt.where(Scheme.scheme_type == scheme_type.strip())
    if lifecycle_status:
        stmt = stmt.where(Scheme.lifecycle_status == lifecycle_status.strip().upper())

    # Strict AC-13 isolation for contractor roles pushed to SQL
    if actor.role in CONTRACTOR_ROLES:
        if actor.contractor_id is None:
            stmt = stmt.where(false())
        else:
            stmt = stmt.where(latest_asgn.contractor_id == actor.contractor_id)

    if contractor_code:
        stmt = stmt.where(func.upper(latest_asgn.contractor_code) == contractor_code.strip().upper())

    if reassigned_only:
        reassigned_subq = (
            select(SchemeAssignment.scheme_id)
            .group_by(SchemeAssignment.scheme_id)
            .having(func.count(SchemeAssignment.id) > 1)
        )
        stmt = stmt.where(Scheme.id.in_(reassigned_subq))

    if search:
        q = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Scheme.scheme_no).like(q),
                func.lower(Scheme.scheme_type).like(q),
                func.lower(func.coalesce(Scheme.title, "")).like(q),
                func.lower(func.coalesce(Scheme.location, "")).like(q),
                func.lower(func.coalesce(latest_asgn.contractor_code, "")).like(q),
                func.lower(func.coalesce(latest_asgn.contractor_name, "")).like(q),
            )
        )

    if current_stage_code:
        # Stage-code matching inspects IN_PROGRESS / next-eligible stages on latest assignment
        target_code = current_stage_code.strip().upper()
        candidates = db.scalars(stmt).all()
        filtered = [
            s
            for s in candidates
            if target_code in {c.upper() for c in get_current_stage_codes(_latest_assignment(s))}
        ]
        total = len(filtered)
        page = filtered[offset : offset + limit]
    else:
        count_stmt = select(func.count()).select_from(stmt.order_by(None).subquery())
        total = db.scalar(count_stmt) or 0
        page = list(db.scalars(stmt.offset(offset).limit(limit)).all())

    return SchemeListResponse(
        total=total,
        limit=limit,
        offset=offset,
        items=[build_scheme_list_item(s) for s in page],
    )


@router.get("/{scheme_id}", response_model=SchemeDetailResponse)
def get_scheme_detail(
    scheme_id: uuid.UUID,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SchemeDetailResponse:
    """Return full scheme detail with CON-11 markers, assignment history, and audit timeline."""
    scheme = _load_scheme_full(db, scheme_id)
    if scheme is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scheme not found")
    _assert_can_view_scheme(actor, scheme)

    base = build_scheme_list_item(scheme)
    ordered_assignments = sorted(scheme.assignments, key=lambda a: a.assignment_seq)
    prior_assignments = ordered_assignments[:-1] if len(ordered_assignments) > 1 else []
    prior_read_only = all(a.is_read_only for a in prior_assignments) if prior_assignments else True

    audit_entries = db.scalars(
        select(AuditLog)
        .where(AuditLog.scheme_id == scheme.id)
        .order_by(AuditLog.occurred_at.asc(), AuditLog.id.asc())
    ).all()
    correction_reqs = db.scalars(
        select(CorrectionRequest)
        .where(CorrectionRequest.scheme_id == scheme.id)
        .order_by(CorrectionRequest.created_at.desc())
    ).all()

    return SchemeDetailResponse(
        **base.model_dump(),
        prior_assignments_read_only=prior_read_only,
        assignment_history=[serialize_assignment(a) for a in ordered_assignments],
        audit_timeline=[serialize_audit_entry(e) for e in audit_entries],
        correction_requests=[serialize_correction_request(r) for r in correction_reqs],
    )


@router.get("/{scheme_id}/metrics", response_model=SchemeMetricsDetailResponse)
def get_scheme_metrics(
    scheme_id: uuid.UUID,
    assignment_id: uuid.UUID | None = Query(default=None),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SchemeMetricsDetailResponse:
    """Return FR-4 interval-union metrics, stage breakdown, and idle gaps for a scheme."""
    scheme = _load_scheme_full(db, scheme_id)
    if scheme is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scheme not found")
    _assert_can_view_scheme(actor, scheme)

    target_assignment: SchemeAssignment | None
    if assignment_id is not None:
        target_assignment = next((a for a in scheme.assignments if a.id == assignment_id), None)
        if target_assignment is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Assignment not found for this scheme",
            )
    else:
        target_assignment = _latest_assignment(scheme)

    if target_assignment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scheme has no assignments",
        )

    metrics = compute_assignment_metrics(target_assignment.stages)
    breakdown, gaps = compute_stage_breakdown_and_gaps(target_assignment.stages)
    return SchemeMetricsDetailResponse(
        scheme_id=scheme.id,
        assignment_id=target_assignment.id,
        assignment_seq=target_assignment.assignment_seq,
        metrics=serialize_metrics(metrics),
        stage_breakdown=breakdown,
        idle_gaps=gaps,
    )


@router.post(
    "/{scheme_id}/stages",
    response_model=SchemeStageResponse,
    status_code=status.HTTP_201_CREATED,
)
def api_insert_stage(
    scheme_id: uuid.UUID,
    payload: InsertStageRequest,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SchemeStageResponse:
    """CON-07: Insert a stage from the catalog into a scheme's open assignment."""
    scheme = _load_scheme_full(db, scheme_id)
    if scheme is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scheme not found")

    if payload.assignment_id is not None:
        target = next((a for a in scheme.assignments if a.id == payload.assignment_id), None)
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Assignment not found for this scheme",
            )
    else:
        target = next((a for a in scheme.assignments if a.status == "OPEN"), None)
        if target is None:
            target = _latest_assignment(scheme)
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Scheme has no assignment",
            )

    try:
        stage = insert_stage(
            db,
            assignment_id=target.id,
            stage_code=payload.stage_code.strip().upper(),
            sequence_order=payload.sequence_order,
            actor=actor,
            parallel_group=payload.parallel_group,
            standard_days=payload.standard_days,
            is_mandatory=payload.is_mandatory,
        )
        db.commit()
        db.refresh(stage)
        return serialize_stage(stage)
    except PermissionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except StageTransitionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/{scheme_id}/early-close", response_model=SchemeDetailResponse)
def api_early_close_scheme(
    scheme_id: uuid.UUID,
    payload: EarlyCloseRequest,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SchemeDetailResponse:
    """CLS-02..06: Supervisor/Admin early close or cancel of a scheme."""
    if db.get(Scheme, scheme_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scheme not found")
    try:
        early_close_scheme(
            db,
            scheme_id=scheme_id,
            actor=actor,
            reason=payload.reason,
            cancel=payload.cancel,
        )
        db.commit()
    except PermissionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except StageTransitionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc

    return get_scheme_detail(scheme_id=scheme_id, actor=actor, db=db)
