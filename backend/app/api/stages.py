"""FR-3 stage transition endpoints (server-clock only, parallel gating, bulk actions, CON-08)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.schemas import (
    BulkStageActionItemResult,
    BulkStageActionRequest,
    BulkStageActionResponse,
    RemoveStageRequest,
    SchemeStageResponse,
    StageActionRequest,
    StageEndAndNextResponse,
    StageEndResponse,
)
from app.api.serializers import serialize_stage
from app.db.models import SchemeStage, User
from app.db.session import get_db
from app.stages.state_machine import (
    StageTransitionError,
    end_and_next_stage,
    end_stage,
    remove_stage,
    start_stage,
)

router = APIRouter(prefix="/stages", tags=["stages"])


def _ensure_stage_exists(db: Session, scheme_stage_id: uuid.UUID) -> SchemeStage:
    stage = db.get(SchemeStage, scheme_stage_id)
    if stage is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SchemeStage not found")
    return stage


@router.post("/{scheme_stage_id}/start", response_model=SchemeStageResponse)
def api_start_stage(
    scheme_stage_id: uuid.UUID,
    payload: StageActionRequest | None = None,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SchemeStageResponse:
    """Start a stage using the server UTC clock (ignores client_timestamp)."""
    _ensure_stage_exists(db, scheme_stage_id)
    body = payload or StageActionRequest()
    try:
        stage = start_stage(
            db,
            scheme_stage_id=scheme_stage_id,
            actor=actor,
            client_timestamp=body.client_timestamp,
            notes=body.notes,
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


@router.post("/{scheme_stage_id}/end", response_model=StageEndResponse)
def api_end_stage(
    scheme_stage_id: uuid.UUID,
    payload: StageActionRequest | None = None,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StageEndResponse:
    """End an IN_PROGRESS stage using the server UTC clock (may trigger CLS-01 auto-close)."""
    _ensure_stage_exists(db, scheme_stage_id)
    body = payload or StageActionRequest()
    try:
        stage, auto_closed = end_stage(
            db,
            scheme_stage_id=scheme_stage_id,
            actor=actor,
            client_timestamp=body.client_timestamp,
            notes=body.notes,
        )
        db.commit()
        db.refresh(stage)
        return StageEndResponse(stage=serialize_stage(stage), scheme_auto_closed=auto_closed)
    except PermissionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except StageTransitionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/{scheme_stage_id}/end-and-next", response_model=StageEndAndNextResponse)
def api_end_and_next_stage(
    scheme_stage_id: uuid.UUID,
    payload: StageActionRequest | None = None,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StageEndAndNextResponse:
    """End the current stage and auto-start eligible next stage(s), including parallel steps."""
    _ensure_stage_exists(db, scheme_stage_id)
    body = payload or StageActionRequest()
    try:
        completed, started_next, auto_closed = end_and_next_stage(
            db,
            scheme_stage_id=scheme_stage_id,
            actor=actor,
            client_timestamp=body.client_timestamp,
            notes=body.notes,
        )
        db.commit()
        db.refresh(completed)
        for st in started_next:
            db.refresh(st)
        return StageEndAndNextResponse(
            completed_stage=serialize_stage(completed),
            started_next_stages=[serialize_stage(s) for s in started_next],
            scheme_auto_closed=auto_closed,
        )
    except PermissionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except StageTransitionError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/bulk-action", response_model=BulkStageActionResponse)
def api_bulk_stage_action(
    payload: BulkStageActionRequest,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BulkStageActionResponse:
    """Execute START, END, or END_AND_NEXT across multiple stages with per-item outcomes."""
    results: list[BulkStageActionItemResult] = []
    succeeded = 0
    failed = 0

    for stage_id in payload.scheme_stage_ids:
        stage_obj = db.get(SchemeStage, stage_id)
        if stage_obj is None:
            failed += 1
            results.append(
                BulkStageActionItemResult(
                    scheme_stage_id=stage_id,
                    ok=False,
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="SchemeStage not found",
                )
            )
            continue

        try:
            if payload.action == "START":
                st = start_stage(
                    db,
                    scheme_stage_id=stage_id,
                    actor=actor,
                    client_timestamp=payload.client_timestamp,
                    notes=payload.notes,
                )
                db.commit()
                succeeded += 1
                results.append(
                    BulkStageActionItemResult(
                        scheme_stage_id=stage_id,
                        ok=True,
                        status_code=status.HTTP_200_OK,
                        stage_code=st.stage_code,
                        new_status=st.status,
                    )
                )
            elif payload.action == "END":
                st, auto_closed = end_stage(
                    db,
                    scheme_stage_id=stage_id,
                    actor=actor,
                    client_timestamp=payload.client_timestamp,
                    notes=payload.notes,
                )
                db.commit()
                succeeded += 1
                results.append(
                    BulkStageActionItemResult(
                        scheme_stage_id=stage_id,
                        ok=True,
                        status_code=status.HTTP_200_OK,
                        stage_code=st.stage_code,
                        new_status=st.status,
                        scheme_auto_closed=auto_closed,
                    )
                )
            else:
                st, next_stages, auto_closed = end_and_next_stage(
                    db,
                    scheme_stage_id=stage_id,
                    actor=actor,
                    client_timestamp=payload.client_timestamp,
                    notes=payload.notes,
                )
                db.commit()
                succeeded += 1
                results.append(
                    BulkStageActionItemResult(
                        scheme_stage_id=stage_id,
                        ok=True,
                        status_code=status.HTTP_200_OK,
                        stage_code=st.stage_code,
                        new_status=st.status,
                        scheme_auto_closed=auto_closed,
                        started_next_stage_codes=[ns.stage_code for ns in next_stages],
                    )
                )
        except PermissionError as exc:
            db.rollback()
            failed += 1
            results.append(
                BulkStageActionItemResult(
                    scheme_stage_id=stage_id,
                    ok=False,
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=str(exc),
                )
            )
        except StageTransitionError as exc:
            db.rollback()
            failed += 1
            results.append(
                BulkStageActionItemResult(
                    scheme_stage_id=stage_id,
                    ok=False,
                    status_code=status.HTTP_409_CONFLICT,
                    detail=str(exc),
                )
            )

    return BulkStageActionResponse(
        action=payload.action,
        total=len(payload.scheme_stage_ids),
        succeeded=succeeded,
        failed=failed,
        results=results,
    )


@router.post("/{scheme_stage_id}/remove", response_model=SchemeStageResponse)
def api_remove_stage(
    scheme_stage_id: uuid.UUID,
    payload: RemoveStageRequest | None = None,
    actor: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SchemeStageResponse:
    """CON-08: Remove a NOT_STARTED non-mandatory stage (or mandatory with supervisor override)."""
    _ensure_stage_exists(db, scheme_stage_id)
    body = payload or RemoveStageRequest()
    try:
        stage = remove_stage(
            db,
            scheme_stage_id=scheme_stage_id,
            actor=actor,
            supervisor_override=body.supervisor_override,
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
