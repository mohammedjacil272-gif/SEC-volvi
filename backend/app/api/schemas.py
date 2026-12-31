"""Pydantic request/response schemas for the Phase 1 REST API."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    username: str
    email: str
    full_name: str
    role: str
    contractor_id: uuid.UUID | None = None
    contractor_code: str | None = None
    is_active: bool


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    expires_at_riyadh: str
    user: UserResponse


# ---------------------------------------------------------------------------
# Metrics / Shared
# ---------------------------------------------------------------------------


class AssignmentMetricsResponse(BaseModel):
    active_hours: float
    idle_hours: float
    lifecycle_hours: float
    effort_hours: float
    standard_days_total: int
    variance_hours: float
    active_formatted: str
    idle_formatted: str
    lifecycle_formatted: str
    effort_formatted: str
    first_started_at_riyadh: str | None = None
    last_ended_at_riyadh: str | None = None


class StageDurationBreakdown(BaseModel):
    scheme_stage_id: uuid.UUID
    stage_code: str
    stage_name: str
    status: str
    standard_days: int
    active_hours: float
    variance_hours: float
    started_at_riyadh: str | None = None
    ended_at_riyadh: str | None = None


class IdleGapItem(BaseModel):
    from_stage_code: str
    to_stage_code: str
    gap_start_riyadh: str
    gap_end_riyadh: str
    gap_hours: float


# ---------------------------------------------------------------------------
# Imports (FR-1)
# ---------------------------------------------------------------------------


class ImportLockResponse(BaseModel):
    locked: bool
    locked_by: str | None = None
    locked_at: str | None = None
    locked_at_riyadh: str | None = None


class ImportUnlockRequest(BaseModel):
    reason: str = Field(default="Manual admin unlock of stale IMP-09 lock", min_length=1)


class ImportRowResultResponse(BaseModel):
    id: uuid.UUID
    row_number: int
    raw_scheme_no: str | None = None
    raw_scheme_type: str | None = None
    normalized_scheme_no: str | None = None
    normalized_scheme_type: str | None = None
    classification: str
    errors: list[str]
    warnings: list[str]
    diff_summary: dict[str, Any] | None = None


class ImportBatchSummaryResponse(BaseModel):
    id: uuid.UUID
    file_name: str
    file_sha256: str
    mapping_profile_id: uuid.UUID | None = None
    uploaded_by_user_id: uuid.UUID | None = None
    mode: str
    status: str
    total_rows: int
    created_count: int
    updated_count: int
    reassigned_count: int
    unchanged_count: int
    rejected_count: int
    warning_count: int
    duplicate_file_hash: bool = False
    created_at: datetime
    created_at_riyadh: str | None = None
    committed_at: datetime | None = None
    committed_at_riyadh: str | None = None


class ImportBatchDetailResponse(ImportBatchSummaryResponse):
    rows: list[ImportRowResultResponse]


# ---------------------------------------------------------------------------
# Schemes, Assignments, Stages & Corrections (FR-2/3/6)
# ---------------------------------------------------------------------------


class SchemeStageResponse(BaseModel):
    id: uuid.UUID
    assignment_id: uuid.UUID
    stage_code: str
    stage_name: str
    sequence_order: int
    parallel_group: str | None = None
    standard_days: int
    is_mandatory: bool
    is_inserted: bool
    is_removed: bool
    status: str
    started_at: datetime | None = None
    started_at_riyadh: str | None = None
    ended_at: datetime | None = None
    ended_at_riyadh: str | None = None
    notes: str | None = None


class SchemeAssignmentResponse(BaseModel):
    id: uuid.UUID
    scheme_id: uuid.UUID
    contractor_id: uuid.UUID | None = None
    contractor_code: str
    contractor_name: str
    assignment_seq: int
    status: str
    is_read_only: bool
    assigned_at: datetime
    assigned_at_riyadh: str | None = None
    closed_at: datetime | None = None
    closed_at_riyadh: str | None = None
    close_reason: str | None = None
    stages: list[SchemeStageResponse]
    metrics: AssignmentMetricsResponse


class AuditLogResponse(BaseModel):
    id: uuid.UUID
    occurred_at: datetime
    occurred_at_riyadh: str | None = None
    actor_user_id: uuid.UUID | None = None
    actor_username: str | None = None
    actor_role: str | None = None
    action: str
    entity_type: str
    entity_id: str
    scheme_id: uuid.UUID | None = None
    assignment_id: uuid.UUID | None = None
    details: dict[str, Any]


class CorrectionRequestCreate(BaseModel):
    scheme_stage_id: uuid.UUID
    request_type: str = Field(default="TIMESTAMP_CORRECTION", min_length=1, max_length=32)
    reason: str = Field(min_length=1)
    proposed_started_at: datetime | None = None
    proposed_ended_at: datetime | None = None

    @model_validator(mode="after")
    def _validate_range(self) -> CorrectionRequestCreate:
        if (
            self.proposed_started_at is not None
            and self.proposed_ended_at is not None
            and self.proposed_ended_at <= self.proposed_started_at
        ):
            raise ValueError("proposed_ended_at must be after proposed_started_at")
        return self


class CorrectionRequestResolve(BaseModel):
    approve: bool
    review_notes: str | None = None


class CorrectionRequestResponse(BaseModel):
    id: uuid.UUID
    scheme_id: uuid.UUID
    assignment_id: uuid.UUID
    scheme_stage_id: uuid.UUID
    requested_by_user_id: uuid.UUID
    request_type: str
    reason: str
    proposed_started_at: datetime | None = None
    proposed_started_at_riyadh: str | None = None
    proposed_ended_at: datetime | None = None
    proposed_ended_at_riyadh: str | None = None
    status: str
    reviewed_by_user_id: uuid.UUID | None = None
    reviewed_at: datetime | None = None
    reviewed_at_riyadh: str | None = None
    review_notes: str | None = None
    created_at: datetime
    created_at_riyadh: str | None = None


class SchemeListItemResponse(BaseModel):
    id: uuid.UUID
    scheme_no: str
    scheme_type: str
    title: str | None = None
    location: str | None = None
    uds_status: str | None = None
    lifecycle_status: str
    closed_at: datetime | None = None
    closed_at_riyadh: str | None = None
    closed_reason: str | None = None
    # CON-11 markers
    is_reassigned: bool
    assignment_count: int
    reassignment_count: int
    reassignment_marker: str | None = None
    current_assignment_id: uuid.UUID | None = None
    current_assignment_seq: int | None = None
    current_contractor_code: str | None = None
    current_contractor_name: str | None = None
    current_stages: list[str]
    metrics: AssignmentMetricsResponse | None = None
    created_at: datetime
    created_at_riyadh: str | None = None
    updated_at: datetime
    updated_at_riyadh: str | None = None


class SchemeListResponse(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[SchemeListItemResponse]


class SchemeDetailResponse(SchemeListItemResponse):
    prior_assignments_read_only: bool
    assignment_history: list[SchemeAssignmentResponse]
    audit_timeline: list[AuditLogResponse]
    correction_requests: list[CorrectionRequestResponse]


class SchemeMetricsDetailResponse(BaseModel):
    scheme_id: uuid.UUID
    assignment_id: uuid.UUID
    assignment_seq: int
    metrics: AssignmentMetricsResponse
    stage_breakdown: list[StageDurationBreakdown]
    idle_gaps: list[IdleGapItem]


class StageActionRequest(BaseModel):
    notes: str | None = None
    # Accepted solely so we can explicitly ignore client-supplied timestamps (AC-19)
    client_timestamp: datetime | None = None


class StageEndResponse(BaseModel):
    stage: SchemeStageResponse
    scheme_auto_closed: bool


class StageEndAndNextResponse(BaseModel):
    completed_stage: SchemeStageResponse
    started_next_stages: list[SchemeStageResponse]
    scheme_auto_closed: bool


class BulkStageActionRequest(BaseModel):
    action: Literal["START", "END", "END_AND_NEXT"]
    scheme_stage_ids: list[uuid.UUID] = Field(min_length=1, max_length=200)
    notes: str | None = None
    client_timestamp: datetime | None = None


class BulkStageActionItemResult(BaseModel):
    scheme_stage_id: uuid.UUID
    ok: bool
    status_code: int
    detail: str | None = None
    stage_code: str | None = None
    new_status: str | None = None
    scheme_auto_closed: bool = False
    started_next_stage_codes: list[str] = Field(default_factory=list)


class BulkStageActionResponse(BaseModel):
    action: str
    total: int
    succeeded: int
    failed: int
    results: list[BulkStageActionItemResult]


class InsertStageRequest(BaseModel):
    stage_code: str = Field(min_length=1, max_length=16)
    sequence_order: int = Field(ge=1)
    assignment_id: uuid.UUID | None = None
    parallel_group: str | None = None
    standard_days: int | None = Field(default=None, ge=1)
    is_mandatory: bool | None = None


class RemoveStageRequest(BaseModel):
    supervisor_override: bool = False


class EarlyCloseRequest(BaseModel):
    reason: str = Field(min_length=1)
    cancel: bool = False


# ---------------------------------------------------------------------------
# Admin Config
# ---------------------------------------------------------------------------


class ImportMappingProfileCreate(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    header_row_index: int = Field(default=1, ge=1)
    column_map: dict[str, str]
    closed_status_values: list[str] = Field(default_factory=lambda: ["CLOSED", "COMPLETED", "ENERGIZED"])
    cancelled_status_values: list[str] = Field(default_factory=lambda: ["CANCELLED", "CANCELED"])
    is_default: bool = False


class ImportMappingProfileVersionCreate(BaseModel):
    name: str | None = Field(default=None, max_length=128)
    header_row_index: int | None = Field(default=None, ge=1)
    column_map: dict[str, str] | None = None
    closed_status_values: list[str] | None = None
    cancelled_status_values: list[str] | None = None
    is_default: bool = False


class ImportMappingProfileResponse(BaseModel):
    id: uuid.UUID
    name: str
    is_default: bool
    is_active: bool
    header_row_index: int
    column_map: dict[str, Any]
    closed_status_values: list[str]
    cancelled_status_values: list[str]
    version: int
    created_at: datetime
    created_at_riyadh: str | None = None
    updated_at: datetime
    updated_at_riyadh: str | None = None


class StageMasterCreate(BaseModel):
    code: str = Field(min_length=1, max_length=16)
    name: str = Field(min_length=1, max_length=128)
    default_standard_days: int = Field(default=5, ge=1)
    default_is_mandatory: bool = True
    is_active: bool = True
    category: str | None = None
    description: str | None = None


class StageMasterUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=128)
    default_standard_days: int | None = Field(default=None, ge=1)
    default_is_mandatory: bool | None = None
    is_active: bool | None = None
    category: str | None = None
    description: str | None = None


class StageMasterResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    default_standard_days: int
    default_is_mandatory: bool
    is_active: bool = True
    category: str | None = None
    description: str | None = None


class TemplateStageItemInput(BaseModel):
    stage_code: str = Field(min_length=1, max_length=16)
    sequence_order: int = Field(ge=1)
    parallel_group: str | None = None
    standard_days: int | None = Field(default=None, ge=1)
    is_mandatory: bool | None = None


class TemplateStageItemResponse(BaseModel):
    id: uuid.UUID
    stage_id: uuid.UUID
    stage_code: str
    stage_name: str
    sequence_order: int
    parallel_group: str | None = None
    standard_days: int
    is_mandatory: bool


class SchemeTypeCreate(BaseModel):
    code: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=128)
    description: str | None = None
    is_temporary_template: bool = True
    is_active: bool = True


class SchemeTypeResponse(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    description: str | None = None
    is_temporary_template: bool
    is_active: bool
    template_stages: list[TemplateStageItemResponse]


class SystemSettingUpdate(BaseModel):
    value: dict[str, Any]
    description: str | None = None
    reason: str = Field(min_length=1)


class SystemSettingResponse(BaseModel):
    id: uuid.UUID
    key: str
    value: dict[str, Any]
    description: str | None = None
    updated_at: datetime
    updated_at_riyadh: str | None = None
    updated_by_user_id: uuid.UUID | None = None
