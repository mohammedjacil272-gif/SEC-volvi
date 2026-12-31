"""Admin configuration endpoints: versioned import profiles, stage master/templates, settings, audit log."""

from __future__ import annotations

import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import require_roles
from app.api.schemas import (
    AuditLogResponse,
    ImportMappingProfileCreate,
    ImportMappingProfileResponse,
    ImportMappingProfileVersionCreate,
    SchemeTypeCreate,
    SchemeTypeResponse,
    StageMasterCreate,
    StageMasterResponse,
    StageMasterUpdate,
    SystemSettingResponse,
    SystemSettingUpdate,
    TemplateStageItemInput,
    TemplateStageItemResponse,
)
from app.api.serializers import serialize_audit_entry
from app.audit.writer import record_audit_event
from app.core.security import UserRole
from datetime import date, datetime, time, timezone
from app.core.time_utils import RIYADH_TZ, format_riyadh
from app.db.models import (
    AuditLog,
    ImportMappingProfile,
    SchemeType,
    SchemeTypeStage,
    Stage,
    SystemSetting,
    User,
)
from app.db.session import get_db

router = APIRouter(prefix="/admin", tags=["admin"])

_VERSION_SUFFIX_RE = re.compile(r"\s+\(v(\d+)\)$")


def _extract_version(name: str) -> tuple[str, int]:
    match = _VERSION_SUFFIX_RE.search(name)
    if match:
        return name[: match.start()].strip(), int(match.group(1))
    return name.strip(), 1


def _serialize_profile(profile: ImportMappingProfile) -> ImportMappingProfileResponse:
    _, ver = _extract_version(profile.name)
    return ImportMappingProfileResponse(
        id=profile.id,
        name=profile.name,
        is_default=profile.is_default,
        is_active=profile.is_active,
        header_row_index=profile.header_row_index,
        column_map=dict(profile.column_map or {}),
        closed_status_values=list(profile.closed_status_values or []),
        cancelled_status_values=list(profile.cancelled_status_values or []),
        version=ver,
        created_at=profile.created_at,
        created_at_riyadh=format_riyadh(profile.created_at),
        updated_at=profile.updated_at,
        updated_at_riyadh=format_riyadh(profile.updated_at),
    )


def _serialize_scheme_type(st: SchemeType) -> SchemeTypeResponse:
    items = sorted(st.template_stages, key=lambda ts: (ts.sequence_order, ts.stage.code))
    return SchemeTypeResponse(
        id=st.id,
        code=st.code,
        name=st.name,
        description=st.description,
        is_temporary_template=st.is_temporary_template,
        is_active=st.is_active,
        template_stages=[
            TemplateStageItemResponse(
                id=ts.id,
                stage_id=ts.stage_id,
                stage_code=ts.stage.code,
                stage_name=ts.stage.name,
                sequence_order=ts.sequence_order,
                parallel_group=ts.parallel_group,
                standard_days=ts.standard_days,
                is_mandatory=ts.is_mandatory,
            )
            for ts in items
        ],
    )


def _serialize_setting(setting: SystemSetting) -> SystemSettingResponse:
    return SystemSettingResponse(
        id=setting.id,
        key=setting.key,
        value=dict(setting.value or {}),
        description=setting.description,
        updated_at=setting.updated_at,
        updated_at_riyadh=format_riyadh(setting.updated_at),
        updated_by_user_id=setting.updated_by_user_id,
    )


# ---------------------------------------------------------------------------
# Versioned import_mapping_profile (zero schema change)
# ---------------------------------------------------------------------------


@router.get("/import-profiles", response_model=list[ImportMappingProfileResponse])
def list_import_profiles(
    _actor: User = Depends(
        require_roles(UserRole.ADMIN, UserRole.IMPORT_OPERATOR, UserRole.CLIENT_SUPERVISOR)
    ),
    db: Session = Depends(get_db),
) -> list[ImportMappingProfileResponse]:
    profiles = db.scalars(
        select(ImportMappingProfile).order_by(ImportMappingProfile.created_at.desc())
    ).all()
    return [_serialize_profile(p) for p in profiles]


@router.post(
    "/import-profiles",
    response_model=ImportMappingProfileResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_import_profile(
    payload: ImportMappingProfileCreate,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ImportMappingProfileResponse:
    if db.scalar(select(ImportMappingProfile).where(ImportMappingProfile.name == payload.name)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"ImportMappingProfile '{payload.name}' already exists",
        )
    if payload.is_default:
        for existing in db.scalars(
            select(ImportMappingProfile).where(ImportMappingProfile.is_default.is_(True))
        ).all():
            existing.is_default = False

    profile = ImportMappingProfile(
        name=payload.name,
        header_row_index=payload.header_row_index,
        column_map=payload.column_map,
        closed_status_values=payload.closed_status_values,
        cancelled_status_values=payload.cancelled_status_values,
        is_default=payload.is_default,
        is_active=True,
    )
    db.add(profile)
    db.flush()
    record_audit_event(
        db,
        action="IMPORT_PROFILE_CREATED",
        entity_type="import_mapping_profile",
        entity_id=profile.id,
        actor=actor,
        details={"name": profile.name, "is_default": profile.is_default},
    )
    db.commit()
    db.refresh(profile)
    return _serialize_profile(profile)


@router.post(
    "/import-profiles/{profile_id}/versions",
    response_model=ImportMappingProfileResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_import_profile_version(
    profile_id: uuid.UUID,
    payload: ImportMappingProfileVersionCreate,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ImportMappingProfileResponse:
    """Create an immutable new version of an existing import_mapping_profile."""
    parent = db.get(ImportMappingProfile, profile_id)
    if parent is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="ImportMappingProfile not found",
        )

    base_name, _ = _extract_version(parent.name)
    all_profiles = db.scalars(select(ImportMappingProfile)).all()
    max_ver = 1
    for p in all_profiles:
        p_base, p_ver = _extract_version(p.name)
        if p_base == base_name:
            max_ver = max(max_ver, p_ver)
    next_ver = max_ver + 1
    new_name = payload.name.strip() if payload.name else f"{base_name} (v{next_ver})"

    if db.scalar(select(ImportMappingProfile).where(ImportMappingProfile.name == new_name)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"ImportMappingProfile '{new_name}' already exists",
        )

    if payload.is_default:
        for existing in db.scalars(
            select(ImportMappingProfile).where(ImportMappingProfile.is_default.is_(True))
        ).all():
            existing.is_default = False

    new_profile = ImportMappingProfile(
        name=new_name,
        header_row_index=(
            payload.header_row_index
            if payload.header_row_index is not None
            else parent.header_row_index
        ),
        column_map=(
            payload.column_map if payload.column_map is not None else dict(parent.column_map or {})
        ),
        closed_status_values=(
            payload.closed_status_values
            if payload.closed_status_values is not None
            else list(parent.closed_status_values or [])
        ),
        cancelled_status_values=(
            payload.cancelled_status_values
            if payload.cancelled_status_values is not None
            else list(parent.cancelled_status_values or [])
        ),
        is_default=payload.is_default,
        is_active=True,
    )
    db.add(new_profile)
    db.flush()
    record_audit_event(
        db,
        action="IMPORT_PROFILE_VERSIONED",
        entity_type="import_mapping_profile",
        entity_id=new_profile.id,
        actor=actor,
        details={
            "parent_profile_id": str(parent.id),
            "parent_name": parent.name,
            "new_name": new_profile.name,
            "version": next_ver,
            "is_default": new_profile.is_default,
        },
    )
    db.commit()
    db.refresh(new_profile)
    return _serialize_profile(new_profile)


# ---------------------------------------------------------------------------
# Stage Master & Scheme Type Templates
# ---------------------------------------------------------------------------


@router.get("/stages", response_model=list[StageMasterResponse])
def list_master_stages(
    _actor: User = Depends(
        require_roles(
            UserRole.ADMIN,
            UserRole.IMPORT_OPERATOR,
            UserRole.CLIENT_SUPERVISOR,
            UserRole.VIEWER,
        )
    ),
    db: Session = Depends(get_db),
) -> list[StageMasterResponse]:
    stages = db.scalars(select(Stage).order_by(Stage.code.asc())).all()
    return [StageMasterResponse.model_validate(s) for s in stages]


@router.post("/stages", response_model=StageMasterResponse, status_code=status.HTTP_201_CREATED)
def create_master_stage(
    payload: StageMasterCreate,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> StageMasterResponse:
    code = payload.code.strip().upper()
    if db.scalar(select(Stage).where(Stage.code == code)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Stage '{code}' already exists",
        )
    stage = Stage(
        code=code,
        name=payload.name.strip(),
        default_standard_days=payload.default_standard_days,
        default_is_mandatory=payload.default_is_mandatory,
        is_active=payload.is_active,
        category=payload.category,
        description=payload.description,
    )
    db.add(stage)
    db.flush()
    record_audit_event(
        db,
        action="STAGE_MASTER_CREATED",
        entity_type="stage",
        entity_id=stage.id,
        actor=actor,
        details={"code": stage.code, "name": stage.name},
    )
    db.commit()
    db.refresh(stage)
    return StageMasterResponse.model_validate(stage)


@router.patch("/stages/{stage_id}", response_model=StageMasterResponse)
def update_master_stage(
    stage_id: uuid.UUID,
    payload: StageMasterUpdate,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> StageMasterResponse:
    stage = db.get(Stage, stage_id)
    if stage is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stage not found")

    changes = payload.model_dump(exclude_unset=True)
    previous = {k: getattr(stage, k) for k in changes}
    for key, value in changes.items():
        setattr(stage, key, value)
    db.flush()
    record_audit_event(
        db,
        action="STAGE_MASTER_UPDATED",
        entity_type="stage",
        entity_id=stage.id,
        actor=actor,
        details={"code": stage.code, "previous": previous, "updated": changes},
    )
    db.commit()
    db.refresh(stage)
    return StageMasterResponse.model_validate(stage)


@router.get("/scheme-types", response_model=list[SchemeTypeResponse])
def list_scheme_types(
    _actor: User = Depends(
        require_roles(
            UserRole.ADMIN,
            UserRole.IMPORT_OPERATOR,
            UserRole.CLIENT_SUPERVISOR,
            UserRole.VIEWER,
        )
    ),
    db: Session = Depends(get_db),
) -> list[SchemeTypeResponse]:
    items = db.scalars(
        select(SchemeType)
        .options(selectinload(SchemeType.template_stages).selectinload(SchemeTypeStage.stage))
        .order_by(SchemeType.code.asc())
    ).all()
    return [_serialize_scheme_type(st) for st in items]


@router.post("/scheme-types", response_model=SchemeTypeResponse, status_code=status.HTTP_201_CREATED)
def create_scheme_type(
    payload: SchemeTypeCreate,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> SchemeTypeResponse:
    code = payload.code.strip()
    if db.scalar(select(SchemeType).where(SchemeType.code == code)):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"SchemeType '{code}' already exists",
        )
    st = SchemeType(
        code=code,
        name=payload.name.strip(),
        description=payload.description,
        is_temporary_template=payload.is_temporary_template,
        is_active=payload.is_active,
    )
    db.add(st)
    db.flush()
    record_audit_event(
        db,
        action="SCHEME_TYPE_CREATED",
        entity_type="scheme_type",
        entity_id=st.id,
        actor=actor,
        details={"code": st.code, "name": st.name},
    )
    db.commit()
    reloaded = db.scalar(
        select(SchemeType)
        .options(selectinload(SchemeType.template_stages).selectinload(SchemeTypeStage.stage))
        .where(SchemeType.id == st.id)
    )
    return _serialize_scheme_type(reloaded)


@router.put("/scheme-types/{scheme_type_id}/template-stages", response_model=SchemeTypeResponse)
def replace_scheme_type_template_stages(
    scheme_type_id: uuid.UUID,
    payload: list[TemplateStageItemInput],
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> SchemeTypeResponse:
    st = db.scalar(
        select(SchemeType)
        .options(selectinload(SchemeType.template_stages).selectinload(SchemeTypeStage.stage))
        .where(SchemeType.id == scheme_type_id)
    )
    if st is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SchemeType not found")

    seen_codes: set[str] = set()
    resolved_items: list[tuple[Stage, TemplateStageItemInput]] = []
    for item in payload:
        code = item.stage_code.strip().upper()
        if code in seen_codes:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Duplicate stage_code '{code}' in template",
            )
        seen_codes.add(code)
        stage_obj = db.scalar(select(Stage).where(Stage.code == code))
        if stage_obj is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Unknown stage_code '{code}'",
            )
        resolved_items.append((stage_obj, item))

    previous_codes = [ts.stage.code for ts in sorted(st.template_stages, key=lambda t: t.sequence_order)]
    st.template_stages.clear()
    db.flush()

    for stage_obj, item in resolved_items:
        db.add(
            SchemeTypeStage(
                scheme_type_id=st.id,
                stage_id=stage_obj.id,
                sequence_order=item.sequence_order,
                parallel_group=item.parallel_group,
                standard_days=(
                    item.standard_days
                    if item.standard_days is not None
                    else stage_obj.default_standard_days
                ),
                is_mandatory=(
                    item.is_mandatory
                    if item.is_mandatory is not None
                    else stage_obj.default_is_mandatory
                ),
            )
        )
    db.flush()
    record_audit_event(
        db,
        action="SCHEME_TYPE_TEMPLATE_UPDATED",
        entity_type="scheme_type",
        entity_id=st.id,
        actor=actor,
        details={
            "code": st.code,
            "previous_stages": previous_codes,
            "new_stages": [item.stage_code.strip().upper() for _, item in resolved_items],
        },
    )
    db.commit()
    db.expire_all()
    reloaded = db.scalar(
        select(SchemeType)
        .options(selectinload(SchemeType.template_stages).selectinload(SchemeTypeStage.stage))
        .where(SchemeType.id == scheme_type_id)
    )
    return _serialize_scheme_type(reloaded)


# ---------------------------------------------------------------------------
# Audited system_setting overrides
# ---------------------------------------------------------------------------


@router.get("/settings", response_model=list[SystemSettingResponse])
def list_system_settings(
    _actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> list[SystemSettingResponse]:
    settings_rows = db.scalars(select(SystemSetting).order_by(SystemSetting.key.asc())).all()
    return [_serialize_setting(s) for s in settings_rows]


@router.put("/settings/{key}", response_model=SystemSettingResponse)
def override_system_setting(
    key: str,
    payload: SystemSettingUpdate,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> SystemSettingResponse:
    setting = db.scalar(select(SystemSetting).where(SystemSetting.key == key))
    previous_value = dict(setting.value or {}) if setting else None

    if setting is None:
        setting = SystemSetting(
            key=key,
            value=payload.value,
            description=payload.description,
            updated_by_user_id=actor.id,
        )
        db.add(setting)
        action = "SYSTEM_SETTING_CREATED"
    else:
        setting.value = payload.value
        if payload.description is not None:
            setting.description = payload.description
        setting.updated_by_user_id = actor.id
        action = "SYSTEM_SETTING_OVERRIDDEN"

    db.flush()
    record_audit_event(
        db,
        action=action,
        entity_type="system_setting",
        entity_id=key,
        actor=actor,
        details={
            "previous_value": previous_value,
            "new_value": payload.value,
            "reason": payload.reason,
        },
    )
    db.commit()
    db.refresh(setting)
    return _serialize_setting(setting)


# ---------------------------------------------------------------------------
# Audit Log Query (read-only)
# ---------------------------------------------------------------------------


@router.get("/audit-log", response_model=list[AuditLogResponse])
def query_audit_log(
    action: str | None = Query(default=None),
    entity_type: str | None = Query(default=None),
    entity_id: str | None = Query(default=None),
    scheme_id: uuid.UUID | None = Query(default=None),
    actor_username: str | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _actor: User = Depends(require_roles(UserRole.ADMIN, UserRole.CLIENT_SUPERVISOR)),
    db: Session = Depends(get_db),
) -> list[AuditLogResponse]:
    stmt = select(AuditLog).order_by(AuditLog.occurred_at.desc(), AuditLog.id.desc())
    if action:
        stmt = stmt.where(AuditLog.action == action.strip().upper())
    if entity_type:
        stmt = stmt.where(AuditLog.entity_type == entity_type.strip())
    if entity_id:
        stmt = stmt.where(AuditLog.entity_id == entity_id.strip())
    if scheme_id is not None:
        stmt = stmt.where(AuditLog.scheme_id == scheme_id)
    if actor_username:
        stmt = stmt.where(AuditLog.actor_username == actor_username.strip())
    if date_from:
        try:
            d_from = date.fromisoformat(date_from.strip())
            start_utc = datetime.combine(d_from, time.min, tzinfo=RIYADH_TZ).astimezone(timezone.utc)
            stmt = stmt.where(AuditLog.occurred_at >= start_utc)
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid date_from format; expected YYYY-MM-DD")
    if date_to:
        try:
            d_to = date.fromisoformat(date_to.strip())
            end_utc = datetime.combine(d_to, time.max, tzinfo=RIYADH_TZ).astimezone(timezone.utc)
            stmt = stmt.where(AuditLog.occurred_at <= end_utc)
        except ValueError:
            raise HTTPException(status_code=422, detail="Invalid date_to format; expected YYYY-MM-DD")

    entries = db.scalars(stmt.offset(offset).limit(limit)).all()
    return [serialize_audit_entry(e) for e in entries]
