"""FR-1 Excel import endpoints: preview, commit, IMP-09 lock, history, and .xlsx report."""

from __future__ import annotations

import json
import uuid
from datetime import datetime
from io import BytesIO

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_roles
from app.api.schemas import (
    ImportBatchDetailResponse,
    ImportBatchSummaryResponse,
    ImportLockResponse,
    ImportRowResultResponse,
    ImportUnlockRequest,
)
from app.audit.writer import record_audit_event
from app.core.config import get_settings
from app.core.security import UserRole
from app.core.time_utils import format_riyadh
from app.db.models import ImportBatch, SystemSetting, User
from app.db.session import get_db
from app.importer.service import ImportLockError, release_commit_lock, run_import

router = APIRouter(prefix="/imports", tags=["imports"])

_ALLOWED_EXTENSIONS = (".xlsx", ".xlsm")


def _serialize_batch_summary(
    batch: ImportBatch,
    *,
    duplicate_file_hash: bool = False,
) -> ImportBatchSummaryResponse:
    return ImportBatchSummaryResponse(
        id=batch.id,
        file_name=batch.file_name,
        file_sha256=batch.file_sha256,
        mapping_profile_id=batch.mapping_profile_id,
        uploaded_by_user_id=batch.uploaded_by_user_id,
        mode=batch.mode,
        status=batch.status,
        total_rows=batch.total_rows,
        created_count=batch.created_count,
        updated_count=batch.updated_count,
        reassigned_count=batch.reassigned_count,
        unchanged_count=batch.unchanged_count,
        rejected_count=batch.rejected_count,
        warning_count=batch.warning_count,
        duplicate_file_hash=duplicate_file_hash,
        created_at=batch.created_at,
        created_at_riyadh=format_riyadh(batch.created_at),
        committed_at=batch.committed_at,
        committed_at_riyadh=format_riyadh(batch.committed_at),
    )


def _serialize_batch_detail(
    batch: ImportBatch,
    *,
    duplicate_file_hash: bool = False,
) -> ImportBatchDetailResponse:
    summary = _serialize_batch_summary(batch, duplicate_file_hash=duplicate_file_hash)
    rows = [
        ImportRowResultResponse(
            id=r.id,
            row_number=r.row_number,
            raw_scheme_no=r.raw_scheme_no,
            raw_scheme_type=r.raw_scheme_type,
            normalized_scheme_no=r.normalized_scheme_no,
            normalized_scheme_type=r.normalized_scheme_type,
            classification=r.classification,
            errors=list(r.errors or []),
            warnings=list(r.warnings or []),
            diff_summary=r.diff_summary,
        )
        for r in sorted(batch.rows, key=lambda item: item.row_number)
    ]
    return ImportBatchDetailResponse(**summary.model_dump(), rows=rows)


async def _read_upload(file: UploadFile) -> tuple[str, bytes]:
    file_name = (file.filename or "").strip()
    if not file_name.lower().endswith(_ALLOWED_EXTENSIONS):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Only .xlsx or .xlsm Excel files are supported",
        )
    max_bytes = get_settings().max_upload_bytes
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Uploaded Excel file exceeds maximum allowed size of {max_bytes} bytes",
            )
        chunks.append(chunk)
    content = b"".join(chunks)
    if not content:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded Excel file is empty",
        )
    return file_name, content


def _parse_profile_id(raw: str | None) -> uuid.UUID | None:
    if raw is None or not raw.strip():
        return None
    try:
        return uuid.UUID(raw.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid mapping_profile_id UUID",
        ) from exc


@router.get("/lock", response_model=ImportLockResponse)
def get_import_lock(
    _actor: User = Depends(require_roles(UserRole.ADMIN, UserRole.IMPORT_OPERATOR)),
    db: Session = Depends(get_db),
) -> ImportLockResponse:
    """Return current IMP-09 single-operator commit lock status."""
    setting = db.scalar(select(SystemSetting).where(SystemSetting.key == "import_commit_lock"))
    val = dict(setting.value or {}) if setting else {}
    locked_at_raw = val.get("locked_at")
    locked_at_riyadh = None
    if locked_at_raw:
        try:
            locked_at_riyadh = format_riyadh(datetime.fromisoformat(locked_at_raw))
        except ValueError:
            locked_at_riyadh = None
    return ImportLockResponse(
        locked=bool(val.get("locked", False)),
        locked_by=val.get("locked_by"),
        locked_at=locked_at_raw,
        locked_at_riyadh=locked_at_riyadh,
    )


@router.post("/unlock", response_model=ImportLockResponse)
def admin_unlock_import(
    payload: ImportUnlockRequest,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ImportLockResponse:
    """ADMIN-only manual release for stale IMP-09 import commit locks."""
    setting = db.scalar(select(SystemSetting).where(SystemSetting.key == "import_commit_lock"))
    prev_value = dict(setting.value or {}) if setting else {}
    release_commit_lock(db, actor)
    record_audit_event(
        db,
        action="IMPORT_LOCK_RELEASED",
        entity_type="system_setting",
        entity_id="import_commit_lock",
        actor=actor,
        details={"previous": prev_value, "reason": payload.reason},
    )
    db.commit()
    return ImportLockResponse(locked=False, locked_by=None, locked_at=None, locked_at_riyadh=None)


@router.post("/preview", response_model=ImportBatchDetailResponse)
async def preview_import(
    file: UploadFile = File(...),
    mapping_profile_id: str | None = Form(default=None),
    actor: User = Depends(require_roles(UserRole.ADMIN, UserRole.IMPORT_OPERATOR)),
    db: Session = Depends(get_db),
) -> ImportBatchDetailResponse:
    """Dry-run Excel import preview (does not mutate schemes or assignments)."""
    file_name, content = await _read_upload(file)
    profile_id = _parse_profile_id(mapping_profile_id)
    try:
        result = run_import(
            db,
            file_name=file_name,
            file_bytes=content,
            actor=actor,
            dry_run=True,
            mapping_profile_id=profile_id,
        )
        db.commit()
    except ValueError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Failed to parse Excel workbook: {exc}",
        ) from exc

    db.refresh(result.batch)
    return _serialize_batch_detail(result.batch, duplicate_file_hash=result.duplicate_file_hash)


@router.post("/commit", response_model=ImportBatchDetailResponse)
async def commit_import(
    file: UploadFile = File(...),
    mapping_profile_id: str | None = Form(default=None),
    actor: User = Depends(require_roles(UserRole.ADMIN, UserRole.IMPORT_OPERATOR)),
    db: Session = Depends(get_db),
) -> ImportBatchDetailResponse:
    """Commit Excel import with IMP-09 single-operator lock protection."""
    file_name, content = await _read_upload(file)
    profile_id = _parse_profile_id(mapping_profile_id)
    try:
        result = run_import(
            db,
            file_name=file_name,
            file_bytes=content,
            actor=actor,
            dry_run=False,
            mapping_profile_id=profile_id,
        )
        db.commit()
    except ImportLockError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except ValueError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Failed to commit Excel import: {exc}",
        ) from exc

    db.refresh(result.batch)
    return _serialize_batch_detail(result.batch, duplicate_file_hash=result.duplicate_file_hash)


@router.get("/batches", response_model=list[ImportBatchSummaryResponse])
def list_import_batches(
    mode: str | None = Query(default=None),
    batch_status: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _actor: User = Depends(
        require_roles(
            UserRole.ADMIN,
            UserRole.IMPORT_OPERATOR,
            UserRole.CLIENT_SUPERVISOR,
            UserRole.VIEWER,
        )
    ),
    db: Session = Depends(get_db),
) -> list[ImportBatchSummaryResponse]:
    """List import batch history (newest first)."""
    stmt = select(ImportBatch).order_by(ImportBatch.created_at.desc())
    if mode:
        stmt = stmt.where(ImportBatch.mode == mode.upper())
    if batch_status:
        stmt = stmt.where(ImportBatch.status == batch_status.upper())
    batches = db.scalars(stmt.offset(offset).limit(limit)).all()
    return [_serialize_batch_summary(b) for b in batches]


@router.get("/batches/{batch_id}", response_model=ImportBatchDetailResponse)
def get_import_batch(
    batch_id: uuid.UUID,
    _actor: User = Depends(
        require_roles(
            UserRole.ADMIN,
            UserRole.IMPORT_OPERATOR,
            UserRole.CLIENT_SUPERVISOR,
            UserRole.VIEWER,
        )
    ),
    db: Session = Depends(get_db),
) -> ImportBatchDetailResponse:
    """Return a single import batch with all row-level results."""
    batch = db.scalar(
        select(ImportBatch)
        .options(selectinload(ImportBatch.rows))
        .where(ImportBatch.id == batch_id)
    )
    if batch is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import batch not found")
    return _serialize_batch_detail(batch)


@router.get("/batches/{batch_id}/report.xlsx")
def download_import_report_xlsx(
    batch_id: uuid.UUID,
    _actor: User = Depends(
        require_roles(
            UserRole.ADMIN,
            UserRole.IMPORT_OPERATOR,
            UserRole.CLIENT_SUPERVISOR,
            UserRole.VIEWER,
        )
    ),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Download an .xlsx result report for an import batch."""
    batch = db.scalar(
        select(ImportBatch)
        .options(selectinload(ImportBatch.rows))
        .where(ImportBatch.id == batch_id)
    )
    if batch is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import batch not found")

    wb = Workbook()
    ws_summary = wb.active
    ws_summary.title = "Summary"
    ws_summary.append(["Field", "Value"])
    summary_rows = [
        ("Batch ID", str(batch.id)),
        ("File Name", batch.file_name),
        ("SHA-256", batch.file_sha256),
        ("Mode", batch.mode),
        ("Status", batch.status),
        ("Total Rows", batch.total_rows),
        ("Created", batch.created_count),
        ("Updated", batch.updated_count),
        ("Reassigned", batch.reassigned_count),
        ("Unchanged", batch.unchanged_count),
        ("Rejected", batch.rejected_count),
        ("Warnings", batch.warning_count),
        ("Created At (Asia/Riyadh)", format_riyadh(batch.created_at) or ""),
        ("Committed At (Asia/Riyadh)", format_riyadh(batch.committed_at) or ""),
    ]
    for k, v in summary_rows:
        ws_summary.append([k, v])

    ws_rows = wb.create_sheet(title="Row Results")
    ws_rows.append(
        [
            "Row #",
            "Raw Scheme No",
            "Raw Scheme Type",
            "Normalized Scheme No",
            "Normalized Scheme Type",
            "Classification",
            "Errors",
            "Warnings",
            "Diff Summary",
        ]
    )
    for row in sorted(batch.rows, key=lambda item: item.row_number):
        ws_rows.append(
            [
                row.row_number,
                row.raw_scheme_no or "",
                row.raw_scheme_type or "",
                row.normalized_scheme_no or "",
                row.normalized_scheme_type or "",
                row.classification,
                "; ".join(row.errors or []),
                "; ".join(row.warnings or []),
                json.dumps(row.diff_summary) if row.diff_summary else "",
            ]
        )

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)

    filename = f"import_report_{str(batch.id)[:8]}.xlsx"
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
