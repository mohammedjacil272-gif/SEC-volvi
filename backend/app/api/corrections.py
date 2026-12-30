"""CON-05 correction request endpoints: create, list, and admin/supervisor resolve."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.schemas import (
    CorrectionRequestCreate,
    CorrectionRequestResolve,
    CorrectionRequestResponse,
)
from app.api.serializers import serialize_correction_request
from app.core.security import CONTRACTOR_ROLES
from app.db.models import CorrectionRequest, SchemeAssignment, SchemeStage, User
from app.db.session import get_db
from app.stages.state_machine import (
    StageTransitionError,
    create_correction_request,
    review_correction_request,
)

router = APIRouter(prefix="/correction-requests", tags=["correction-requests"])


@router.get("", response_model=list[CorrectionRequestResponse])
def list_correction_requests(
    request_status: str | None = Query(default=None, alias="status"),
    scheme_id: uuid.UUID | None = Query(default=None),
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CorrectionRequestResponse]:
    """List correction requests (contractor-scoped for contractor roles)."""
    stmt = select(CorrectionRequest).order_by(CorrectionRequest.created_at.desc())
    if request_status:
        stmt = stmt.where(CorrectionRequest.status == request_status.upper())
    if scheme_id is not None:
        stmt = stmt.where(CorrectionRequest.scheme_id == scheme_id)
    if actor.role in CONTRACTOR_ROLES:
        stmt = stmt.join(
            SchemeAssignment, SchemeAssignment.id == CorrectionRequest.assignment_id
        ).where(SchemeAssignment.contractor_id == actor.contractor_id)

    items = db.scalars(stmt).all()
    return [serialize_correction_request(r) for r in items]


@router.post("", response_model=CorrectionRequestResponse, status_code=status.HTTP_201_CREATED)
def api_create_correction_request(
    payload: CorrectionRequestCreate,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CorrectionRequestResponse:
    """CON-05: Submit a timestamp/state correction request."""
    if db.get(SchemeStage, payload.scheme_stage_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SchemeStage not found")
    try:
        req = create_correction_request(
            db,
            scheme_stage_id=payload.scheme_stage_id,
            actor=actor,
            request_type=payload.request_type,
            reason=payload.reason,
            proposed_started_at=payload.proposed_started_at,
            proposed_ended_at=payload.proposed_ended_at,
        )
        db.commit()
        db.refresh(req)
        return serialize_correction_request(req)
    except PermissionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except StageTransitionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/{request_id}/resolve", response_model=CorrectionRequestResponse)
def api_resolve_correction_request(
    request_id: uuid.UUID,
    payload: CorrectionRequestResolve,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CorrectionRequestResponse:
    """CON-05: Approve or reject a correction request (Admin / Client Supervisor only)."""
    if db.get(CorrectionRequest, request_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="CorrectionRequest not found"
        )
    try:
        req = review_correction_request(
            db,
            correction_request_id=request_id,
            reviewer=actor,
            approve=payload.approve,
            review_notes=payload.review_notes,
        )
        db.commit()
        db.refresh(req)
        return serialize_correction_request(req)
    except PermissionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except StageTransitionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
