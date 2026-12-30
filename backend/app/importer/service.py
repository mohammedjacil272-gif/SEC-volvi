"""UDS Excel importer service: dry-run diff preview, IMP-09 commit lock, IMP-10 reassignment."""

from __future__ import annotations

from dataclasses import dataclass, field
from io import BytesIO
from typing import Any

from openpyxl import load_workbook
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from app.audit.writer import record_audit_event
from app.core.time_utils import utc_now_minute
from app.db.models import (
    Contractor,
    ImportBatch,
    ImportMappingProfile,
    ImportRowResult,
    Scheme,
    SchemeAssignment,
    SchemeStage,
    SchemeType,
    SchemeTypeStage,
    SystemSetting,
    User,
)
from app.importer.normalizer import compute_sha256, normalize_key_part, normalize_text


class ImportLockError(RuntimeError):
    """Raised when IMP-09 commit lock is already held."""


@dataclass
class ParsedExcelRow:
    """Normalized row extracted from an Excel worksheet."""

    row_number: int
    raw_scheme_no: str | None
    raw_scheme_type: str | None
    scheme_no: str
    scheme_type: str
    contractor_code: str | None
    contractor_name: str | None
    title: str | None
    location: str | None
    uds_status: str | None


@dataclass
class ImportPreviewResult:
    """Summary returned by dry-run or committed import."""

    batch: ImportBatch
    rows: list[ImportRowResult] = field(default_factory=list)
    duplicate_file_hash: bool = False


def acquire_commit_lock(db: Session, actor: User | None = None) -> SystemSetting:
    """Acquire IMP-09 single-operator import commit lock (fail-fast NOWAIT on PostgreSQL)."""
    stmt = select(SystemSetting).where(SystemSetting.key == "import_commit_lock")
    dialect_name = db.bind.dialect.name if db.bind is not None else ""
    if dialect_name == "postgresql":
        stmt = stmt.with_for_update(nowait=True)
    else:
        stmt = stmt.with_for_update()

    try:
        setting = db.scalar(stmt)
    except OperationalError as exc:
        raise ImportLockError(
            "Import commit lock is held by another concurrent operation"
        ) from exc

    actor_name = actor.username if actor else "system"
    now_iso = utc_now_minute().isoformat()

    if setting is None:
        try:
            with db.begin_nested():
                setting = SystemSetting(
                    key="import_commit_lock",
                    value={"locked": True, "locked_by": actor_name, "locked_at": now_iso},
                    description="IMP-09 single-operator import commit lock",
                    updated_by_user_id=actor.id if actor else None,
                )
                db.add(setting)
                db.flush()
            return setting
        except IntegrityError as exc:
            raise ImportLockError(
                "Import commit lock is held by another concurrent operation"
            ) from exc

    current = dict(setting.value or {})
    if current.get("locked") and current.get("locked_by") != actor_name:
        raise ImportLockError(
            f"Import commit lock is held by {current.get('locked_by')}"
        )

    setting.value = {"locked": True, "locked_by": actor_name, "locked_at": now_iso}
    setting.updated_by_user_id = actor.id if actor else None
    db.flush()
    return setting


def release_commit_lock(db: Session, actor: User | None = None) -> None:
    """Release IMP-09 import commit lock."""
    setting = db.scalar(
        select(SystemSetting).where(SystemSetting.key == "import_commit_lock")
    )
    if setting is not None:
        setting.value = {"locked": False, "locked_by": None, "locked_at": None}
        setting.updated_by_user_id = actor.id if actor else None
        db.flush()


def _get_mapping_profile(
    db: Session, profile_id: Any = None
) -> ImportMappingProfile:
    if profile_id is not None:
        profile = db.get(ImportMappingProfile, profile_id)
        if profile is not None:
            return profile
    profile = db.scalar(
        select(ImportMappingProfile).where(ImportMappingProfile.is_default.is_(True))
    )
    if profile is None:
        raise ValueError("No default ImportMappingProfile configured")
    return profile


def parse_xlsx_rows(
    file_bytes: bytes,
    profile: ImportMappingProfile,
) -> list[ParsedExcelRow]:
    """Read rows from the first worksheet using the mapping profile."""
    wb = load_workbook(filename=BytesIO(file_bytes), data_only=True, read_only=True)
    try:
        ws = wb.active
        rows_iter = ws.iter_rows(values_only=True)
        headers: list[str] = []
        for idx, row in enumerate(rows_iter, start=1):
            if idx == profile.header_row_index:
                headers = [str(cell).strip() if cell is not None else "" for cell in row]
                break

        if not headers:
            return []

        header_index = {name: i for i, name in enumerate(headers) if name}
        col_map = profile.column_map or {}

        def _cell(row_tuple: tuple[Any, ...], logical_key: str) -> Any:
            col_name = col_map.get(logical_key)
            if not col_name or col_name not in header_index:
                return None
            pos = header_index[col_name]
            return row_tuple[pos] if pos < len(row_tuple) else None

        parsed: list[ParsedExcelRow] = []
        for row_num, row_tuple in enumerate(
            rows_iter, start=profile.header_row_index + 1
        ):
            if all(v is None or str(v).strip() == "" for v in row_tuple):
                continue
            raw_no = _cell(row_tuple, "scheme_no")
            raw_type = _cell(row_tuple, "scheme_type")
            parsed.append(
                ParsedExcelRow(
                    row_number=row_num,
                    raw_scheme_no=None if raw_no is None else str(raw_no),
                    raw_scheme_type=None if raw_type is None else str(raw_type),
                    scheme_no=normalize_key_part(raw_no),
                    scheme_type=normalize_key_part(raw_type),
                    contractor_code=normalize_text(_cell(row_tuple, "contractor_code")),
                    contractor_name=normalize_text(_cell(row_tuple, "contractor_name")),
                    title=normalize_text(_cell(row_tuple, "title")),
                    location=normalize_text(_cell(row_tuple, "location")),
                    uds_status=normalize_text(_cell(row_tuple, "uds_status")),
                )
            )
        return parsed
    finally:
        wb.close()


def _instantiate_stages_for_assignment(
    db: Session,
    assignment: SchemeAssignment,
    scheme_type_obj: SchemeType,
) -> list[SchemeStage]:
    """Copy template stages (standard_days & is_mandatory) onto a new assignment."""
    template_stages = db.scalars(
        select(SchemeTypeStage)
        .where(SchemeTypeStage.scheme_type_id == scheme_type_obj.id)
        .order_by(SchemeTypeStage.sequence_order)
    ).all()

    created_stages: list[SchemeStage] = []
    for tmpl in template_stages:
        stage_def = tmpl.stage
        ss = SchemeStage(
            assignment_id=assignment.id,
            stage_id=stage_def.id,
            stage_code=stage_def.code,
            stage_name=stage_def.name,
            sequence_order=tmpl.sequence_order,
            parallel_group=tmpl.parallel_group,
            standard_days=tmpl.standard_days,
            is_mandatory=tmpl.is_mandatory,
            status="NOT_STARTED",
        )
        db.add(ss)
        created_stages.append(ss)
    db.flush()
    return created_stages


def _resolve_contractor(
    db: Session,
    contractor_code: str | None,
    contractor_name: str | None,
    *,
    create_if_missing: bool,
) -> tuple[Contractor | None, str, str]:
    code = contractor_code or "UNASSIGNED"
    name = contractor_name or code
    contractor = db.scalar(select(Contractor).where(Contractor.code == code))
    if contractor is None and create_if_missing and contractor_code:
        contractor = Contractor(code=code, name=name, is_active=True)
        db.add(contractor)
        db.flush()
    if contractor is not None:
        return contractor, contractor.code, contractor.name
    return None, code, name


def run_import(
    db: Session,
    *,
    file_name: str,
    file_bytes: bytes,
    actor: User | None = None,
    dry_run: bool = True,
    mapping_profile_id: Any = None,
) -> ImportPreviewResult:
    """
    Process an Excel import in DRY_RUN (preview) or COMMIT mode.
    Enforces key normalization, in-file duplicate rejection, IMP-09 commit lock,
    IMP-10 reassignment, and IMP-12/CLS-05 closed/cancelled warnings.
    """
    file_sha256 = compute_sha256(file_bytes)
    prior_same_hash = db.scalar(
        select(ImportBatch).where(
            ImportBatch.file_sha256 == file_sha256,
            ImportBatch.status == "COMMITTED",
        )
    )
    duplicate_file_hash = prior_same_hash is not None

    profile = _get_mapping_profile(db, mapping_profile_id)
    parsed_rows = parse_xlsx_rows(file_bytes, profile)

    if not dry_run:
        acquire_commit_lock(db, actor)

    try:
        batch = ImportBatch(
            file_name=file_name,
            file_sha256=file_sha256,
            mapping_profile_id=profile.id,
            uploaded_by_user_id=actor.id if actor else None,
            mode="DRY_RUN" if dry_run else "COMMIT",
            status="PREVIEWED" if dry_run else "COMMITTED",
            total_rows=len(parsed_rows),
            committed_at=None if dry_run else utc_now_minute(),
        )
        db.add(batch)
        db.flush()

        scheme_types = {
            st.code: st
            for st in db.scalars(
                select(SchemeType).where(SchemeType.is_active.is_(True))
            ).all()
        }
        closed_vals = {v.upper() for v in (profile.closed_status_values or [])}
        cancelled_vals = {v.upper() for v in (profile.cancelled_status_values or [])}

        seen_keys: set[tuple[str, str]] = set()
        row_results: list[ImportRowResult] = []
        counts = {
            "CREATED": 0,
            "UPDATED": 0,
            "REASSIGNED": 0,
            "UNCHANGED": 0,
            "REJECTED": 0,
        }
        warning_count = 0

        for prow in parsed_rows:
            errors: list[str] = []
            warnings: list[str] = []
            diff: dict[str, Any] = {}

            if not prow.scheme_no or not prow.scheme_type:
                errors.append("missing scheme_no or scheme_type")

            key = (prow.scheme_no, prow.scheme_type)
            if prow.scheme_no and prow.scheme_type:
                if key in seen_keys:
                    errors.append("duplicate key in file")
                else:
                    seen_keys.add(key)

            if prow.scheme_type and prow.scheme_type not in scheme_types:
                errors.append("unknown scheme type")

            if errors:
                classification = "REJECTED"
                counts[classification] += 1
                rr = ImportRowResult(
                    batch_id=batch.id,
                    row_number=prow.row_number,
                    raw_scheme_no=prow.raw_scheme_no,
                    raw_scheme_type=prow.raw_scheme_type,
                    normalized_scheme_no=prow.scheme_no or None,
                    normalized_scheme_type=prow.scheme_type or None,
                    classification=classification,
                    errors=errors,
                    warnings=warnings,
                    diff_summary=None,
                )
                db.add(rr)
                row_results.append(rr)
                continue

            uds_upper = (prow.uds_status or "").upper()
            is_uds_closed = uds_upper in closed_vals
            is_uds_cancelled = uds_upper in cancelled_vals
            if is_uds_closed or is_uds_cancelled:
                warnings.append("Cancelled / closed in UDS")

            existing_scheme = db.scalar(
                select(Scheme).where(
                    Scheme.scheme_no == prow.scheme_no,
                    Scheme.scheme_type == prow.scheme_type,
                )
            )

            if existing_scheme is None:
                classification = "CREATED"
                diff = {
                    "contractor_code": prow.contractor_code,
                    "uds_status": prow.uds_status,
                }
                if not dry_run:
                    now = utc_now_minute()
                    new_lifecycle = (
                        "CANCELLED"
                        if is_uds_cancelled
                        else ("CLOSED" if is_uds_closed else "OPEN")
                    )
                    scheme = Scheme(
                        scheme_no=prow.scheme_no,
                        scheme_type=prow.scheme_type,
                        title=prow.title,
                        location=prow.location,
                        uds_status=prow.uds_status,
                        lifecycle_status=new_lifecycle,
                        closed_at=now if new_lifecycle != "OPEN" else None,
                        closed_reason="UDS_IMPORT" if new_lifecycle != "OPEN" else None,
                        last_import_batch_id=batch.id,
                    )
                    db.add(scheme)
                    db.flush()

                    contractor_obj, c_code, c_name = _resolve_contractor(
                        db,
                        prow.contractor_code,
                        prow.contractor_name,
                        create_if_missing=True,
                    )
                    assignment = SchemeAssignment(
                        scheme_id=scheme.id,
                        contractor_id=contractor_obj.id if contractor_obj else None,
                        contractor_code=c_code,
                        contractor_name=c_name,
                        assignment_seq=1,
                        status="OPEN" if new_lifecycle == "OPEN" else "CLOSED",
                        is_read_only=new_lifecycle != "OPEN",
                        assigned_at=now,
                        closed_at=now if new_lifecycle != "OPEN" else None,
                        close_reason="UDS_IMPORT" if new_lifecycle != "OPEN" else None,
                        import_batch_id=batch.id,
                    )
                    db.add(assignment)
                    db.flush()

                    _instantiate_stages_for_assignment(
                        db, assignment, scheme_types[prow.scheme_type]
                    )
                    record_audit_event(
                        db,
                        action="SCHEME_CREATED",
                        entity_type="scheme",
                        entity_id=scheme.id,
                        actor=actor,
                        scheme_id=scheme.id,
                        assignment_id=assignment.id,
                        details={"scheme_no": scheme.scheme_no, "scheme_type": scheme.scheme_type},
                    )
            else:
                latest_assignment = db.scalar(
                    select(SchemeAssignment)
                    .where(SchemeAssignment.scheme_id == existing_scheme.id)
                    .order_by(SchemeAssignment.assignment_seq.desc())
                )
                prev_contractor = (
                    latest_assignment.contractor_code if latest_assignment else None
                )
                incoming_contractor = prow.contractor_code or prev_contractor
                contractor_changed = (
                    incoming_contractor is not None
                    and prev_contractor is not None
                    and incoming_contractor != prev_contractor
                )

                if existing_scheme.lifecycle_status in ("CLOSED", "CANCELLED"):
                    if contractor_changed:
                        warnings.append("contractor changed on closed scheme")
                    meta_changed = any(
                        [
                            prow.title is not None and prow.title != existing_scheme.title,
                            prow.location is not None and prow.location != existing_scheme.location,
                            prow.uds_status is not None and prow.uds_status != existing_scheme.uds_status,
                        ]
                    )
                    classification = "UPDATED" if meta_changed else "UNCHANGED"
                    if not dry_run and meta_changed:
                        if prow.title is not None:
                            existing_scheme.title = prow.title
                        if prow.location is not None:
                            existing_scheme.location = prow.location
                        if prow.uds_status is not None:
                            existing_scheme.uds_status = prow.uds_status
                        existing_scheme.last_import_batch_id = batch.id
                elif contractor_changed:
                    classification = "REASSIGNED"
                    diff = {
                        "previous_contractor": prev_contractor,
                        "new_contractor": incoming_contractor,
                    }
                    if not dry_run:
                        now = utc_now_minute()
                        if latest_assignment is not None and latest_assignment.status == "OPEN":
                            latest_assignment.status = "CLOSED"
                            latest_assignment.is_read_only = True
                            latest_assignment.closed_at = now
                            latest_assignment.close_reason = "REASSIGNED"
                            db.flush()

                        contractor_obj, c_code, c_name = _resolve_contractor(
                            db,
                            incoming_contractor,
                            prow.contractor_name,
                            create_if_missing=True,
                        )
                        next_seq = (
                            (latest_assignment.assignment_seq + 1)
                            if latest_assignment
                            else 1
                        )
                        new_assignment = SchemeAssignment(
                            scheme_id=existing_scheme.id,
                            contractor_id=contractor_obj.id if contractor_obj else None,
                            contractor_code=c_code,
                            contractor_name=c_name,
                            assignment_seq=next_seq,
                            status="OPEN",
                            is_read_only=False,
                            assigned_at=now,
                            import_batch_id=batch.id,
                        )
                        db.add(new_assignment)
                        db.flush()

                        _instantiate_stages_for_assignment(
                            db, new_assignment, scheme_types[prow.scheme_type]
                        )
                        if prow.title is not None:
                            existing_scheme.title = prow.title
                        if prow.location is not None:
                            existing_scheme.location = prow.location
                        if prow.uds_status is not None:
                            existing_scheme.uds_status = prow.uds_status
                        existing_scheme.last_import_batch_id = batch.id

                        record_audit_event(
                            db,
                            action="SCHEME_REASSIGNED",
                            entity_type="scheme_assignment",
                            entity_id=new_assignment.id,
                            actor=actor,
                            scheme_id=existing_scheme.id,
                            assignment_id=new_assignment.id,
                            details=diff,
                        )
                else:
                    # Open scheme, same contractor
                    status_triggers_close = is_uds_closed or is_uds_cancelled
                    meta_changed = status_triggers_close or any(
                        [
                            prow.title is not None and prow.title != existing_scheme.title,
                            prow.location is not None and prow.location != existing_scheme.location,
                            prow.uds_status is not None and prow.uds_status != existing_scheme.uds_status,
                        ]
                    )
                    classification = "UPDATED" if meta_changed else "UNCHANGED"
                    if not dry_run and meta_changed:
                        now = utc_now_minute()
                        if prow.title is not None:
                            existing_scheme.title = prow.title
                        if prow.location is not None:
                            existing_scheme.location = prow.location
                        if prow.uds_status is not None:
                            existing_scheme.uds_status = prow.uds_status
                        existing_scheme.last_import_batch_id = batch.id
                        if status_triggers_close:
                            existing_scheme.lifecycle_status = (
                                "CANCELLED" if is_uds_cancelled else "CLOSED"
                            )
                            existing_scheme.closed_at = now
                            existing_scheme.closed_reason = "UDS_IMPORT"
                            if latest_assignment and latest_assignment.status == "OPEN":
                                latest_assignment.status = "CLOSED"
                                latest_assignment.is_read_only = True
                                latest_assignment.closed_at = now
                                latest_assignment.close_reason = "UDS_IMPORT"

            counts[classification] += 1
            warning_count += len(warnings)
            rr = ImportRowResult(
                batch_id=batch.id,
                row_number=prow.row_number,
                raw_scheme_no=prow.raw_scheme_no,
                raw_scheme_type=prow.raw_scheme_type,
                normalized_scheme_no=prow.scheme_no,
                normalized_scheme_type=prow.scheme_type,
                classification=classification,
                errors=errors,
                warnings=warnings,
                diff_summary=diff or None,
            )
            db.add(rr)
            row_results.append(rr)

        batch.created_count = counts["CREATED"]
        batch.updated_count = counts["UPDATED"]
        batch.reassigned_count = counts["REASSIGNED"]
        batch.unchanged_count = counts["UNCHANGED"]
        batch.rejected_count = counts["REJECTED"]
        batch.warning_count = warning_count
        db.flush()

        if not dry_run:
            record_audit_event(
                db,
                action="IMPORT_COMMITTED",
                entity_type="import_batch",
                entity_id=batch.id,
                actor=actor,
                details={
                    "file_name": file_name,
                    "file_sha256": file_sha256,
                    **counts,
                    "warning_count": warning_count,
                },
            )

        return ImportPreviewResult(
            batch=batch,
            rows=row_results,
            duplicate_file_hash=duplicate_file_hash,
        )
    finally:
        if not dry_run and db.is_active:
            release_commit_lock(db, actor)
