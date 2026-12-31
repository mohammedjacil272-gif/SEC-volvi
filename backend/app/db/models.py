"""SQLAlchemy 2.0 ORM models for Phase 1 UDS Scheme Import & Stage Tracking."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.time_utils import utc_now_minute
from app.db.base import Base


class SchemeType(Base):
    """Scheme type / workflow template (e.g., 801, 802, 440, 901-912)."""

    __tablename__ = "scheme_type"
    __table_args__ = (
        CheckConstraint("standard_days > 0", name="ck_scheme_type_standard_days_pos"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    name_ar: Mapped[str | None] = mapped_column(String(255), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    standard_days: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    is_temporary_template: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_sequence_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    catalog_source: Mapped[str | None] = mapped_column(String(64), nullable=True)
    catalog_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute, onupdate=utc_now_minute
    )

    template_stages: Mapped[list[SchemeTypeStage]] = relationship(
        back_populates="scheme_type",
        cascade="all, delete-orphan",
        order_by="SchemeTypeStage.sequence_order",
    )


class Stage(Base):
    """Master catalog of stages (S01-S31)."""

    __tablename__ = "stage"
    __table_args__ = (
        CheckConstraint("default_standard_days > 0", name="ck_stage_default_standard_days_pos"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(16), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    name_ar: Mapped[str | None] = mapped_column(String(255), nullable=True)
    default_standard_days: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    default_is_mandatory: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )


class SchemeTypeStage(Base):
    """Template mapping between a scheme_type and ordered/parallel stages."""

    __tablename__ = "scheme_type_stage"
    __table_args__ = (
        UniqueConstraint("scheme_type_id", "stage_id", name="uq_scheme_type_stage"),
        CheckConstraint("standard_days > 0", name="ck_scheme_type_stage_standard_days_pos"),
        CheckConstraint("sequence_order > 0", name="ck_scheme_type_stage_seq_pos"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    scheme_type_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("scheme_type.id", ondelete="CASCADE"), nullable=False, index=True
    )
    stage_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("stage.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)
    parallel_group: Mapped[str | None] = mapped_column(String(32), nullable=True)
    standard_days: Mapped[int] = mapped_column(Integer, nullable=False)
    is_mandatory: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    scheme_type: Mapped[SchemeType] = relationship(back_populates="template_stages")
    stage: Mapped[Stage] = relationship()


class Contractor(Base):
    """Contractor organization."""

    __tablename__ = "contractor"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )


class User(Base):
    """System user with RBAC role and optional contractor scope."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    contractor_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("contractor.id", ondelete="SET NULL"), nullable=True
    )
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )


class Scheme(Base):
    """Master scheme entity keyed by composite (scheme_no, scheme_type)."""

    __tablename__ = "scheme"
    __table_args__ = (
        UniqueConstraint("scheme_no", "scheme_type", name="uq_scheme_no_type"),
        CheckConstraint(
            "lifecycle_status IN ('OPEN', 'CLOSED', 'CANCELLED')",
            name="ck_scheme_lifecycle_status",
        ),
        CheckConstraint(
            "length(trim(scheme_no)) > 0 AND scheme_no = trim(scheme_no) AND substr(scheme_no, 1, 1) <> ''''",
            name="ck_scheme_no_normalized",
        ),
        CheckConstraint(
            "length(trim(scheme_type)) > 0 AND scheme_type = trim(scheme_type) AND substr(scheme_type, 1, 1) <> ''''",
            name="ck_scheme_type_normalized",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    scheme_no: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    scheme_type: Mapped[str] = mapped_column(
        String(32), ForeignKey("scheme_type.code", ondelete="RESTRICT"), nullable=False, index=True
    )
    title: Mapped[str | None] = mapped_column(String(255), nullable=True)
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    uds_status: Mapped[str | None] = mapped_column(String(64), nullable=True)
    lifecycle_status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="OPEN", index=True
    )
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closed_reason: Mapped[str | None] = mapped_column(String(64), nullable=True)
    closed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    last_import_batch_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute, onupdate=utc_now_minute
    )

    assignments: Mapped[list[SchemeAssignment]] = relationship(
        back_populates="scheme",
        order_by="SchemeAssignment.assignment_seq",
    )


class SchemeAssignment(Base):
    """Contractor assignment for a scheme. Only one OPEN assignment allowed per scheme."""

    __tablename__ = "scheme_assignment"
    __table_args__ = (
        UniqueConstraint("scheme_id", "assignment_seq", name="uq_scheme_assignment_seq"),
        CheckConstraint("assignment_seq > 0", name="ck_scheme_assignment_seq_pos"),
        CheckConstraint("status IN ('OPEN', 'CLOSED')", name="ck_scheme_assignment_status"),
        Index(
            "ix_one_open_assignment_per_scheme",
            "scheme_id",
            unique=True,
            postgresql_where=text("status = 'OPEN'"),
            sqlite_where=text("status = 'OPEN'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    scheme_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("scheme.id", ondelete="CASCADE"), nullable=False, index=True
    )
    contractor_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("contractor.id", ondelete="SET NULL"), nullable=True, index=True
    )
    contractor_code: Mapped[str] = mapped_column(String(64), nullable=False)
    contractor_name: Mapped[str] = mapped_column(String(255), nullable=False)
    assignment_seq: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="OPEN", index=True)
    is_read_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    close_reason: Mapped[str | None] = mapped_column(String(64), nullable=True)
    import_batch_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)

    scheme: Mapped[Scheme] = relationship(back_populates="assignments")
    stages: Mapped[list[SchemeStage]] = relationship(
        back_populates="assignment",
        cascade="all, delete-orphan",
        order_by="SchemeStage.sequence_order",
    )


class SchemeStage(Base):
    """Instantiated stage for a scheme_assignment with snapshotted standard_days & is_mandatory."""

    __tablename__ = "scheme_stage"
    __table_args__ = (
        CheckConstraint("standard_days > 0", name="ck_scheme_stage_standard_days_pos"),
        CheckConstraint(
            "status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED', 'CANCELLED')",
            name="ck_scheme_stage_status",
        ),
        CheckConstraint(
            "ended_at IS NULL OR (started_at IS NOT NULL AND ended_at >= started_at)",
            name="ck_scheme_stage_end_after_start",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    assignment_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("scheme_assignment.id", ondelete="CASCADE"), nullable=False, index=True
    )
    stage_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("stage.id", ondelete="SET NULL"), nullable=True
    )
    stage_code: Mapped[str] = mapped_column(String(16), nullable=False)
    stage_name: Mapped[str] = mapped_column(String(128), nullable=False)
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)
    parallel_group: Mapped[str | None] = mapped_column(String(32), nullable=True)
    standard_days: Mapped[int] = mapped_column(Integer, nullable=False)
    is_mandatory: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    is_inserted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_removed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="NOT_STARTED", index=True
    )
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    started_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    ended_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    start_source: Mapped[str | None] = mapped_column(String(32), nullable=True)
    end_source: Mapped[str | None] = mapped_column(String(32), nullable=True)
    inserted_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    inserted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute, onupdate=utc_now_minute
    )

    assignment: Mapped[SchemeAssignment] = relationship(back_populates="stages")


class CorrectionRequest(Base):
    """CON-05: Supervisor-approved correction request for stage timestamps or state."""

    __tablename__ = "correction_request"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    scheme_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("scheme.id", ondelete="CASCADE"), nullable=False, index=True
    )
    assignment_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("scheme_assignment.id", ondelete="CASCADE"), nullable=False
    )
    scheme_stage_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("scheme_stage.id", ondelete="CASCADE"), nullable=False
    )
    requested_by_user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    request_type: Mapped[str] = mapped_column(String(32), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    proposed_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    proposed_ended_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="PENDING", index=True)
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )


class SystemSetting(Base):
    """Key-value configuration settings stored in DB."""

    __tablename__ = "system_setting"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    value: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute, onupdate=utc_now_minute
    )
    updated_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class ImportMappingProfile(Base):
    """Column mapping profile for UDS Excel imports."""

    __tablename__ = "import_mapping_profile"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    header_row_index: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    column_map: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    closed_status_values: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    cancelled_status_values: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute, onupdate=utc_now_minute
    )


class ImportBatch(Base):
    """Record of an Excel dry-run preview or committed import."""

    __tablename__ = "import_batch"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_sha256: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    mapping_profile_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("import_mapping_profile.id", ondelete="SET NULL"), nullable=True
    )
    uploaded_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    mode: Mapped[str] = mapped_column(String(16), nullable=False, default="DRY_RUN")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="PREVIEWED")
    total_rows: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    reassigned_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    unchanged_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    rejected_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    warning_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )
    committed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    rows: Mapped[list[ImportRowResult]] = relationship(
        back_populates="batch",
        cascade="all, delete-orphan",
        order_by="ImportRowResult.row_number",
    )


class ImportRowResult(Base):
    """Per-row classification, diff, errors, and warnings for an import batch."""

    __tablename__ = "import_row_result"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    batch_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("import_batch.id", ondelete="CASCADE"), nullable=False, index=True
    )
    row_number: Mapped[int] = mapped_column(Integer, nullable=False)
    raw_scheme_no: Mapped[str | None] = mapped_column(String(128), nullable=True)
    raw_scheme_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    normalized_scheme_no: Mapped[str | None] = mapped_column(String(64), nullable=True)
    normalized_scheme_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    classification: Mapped[str] = mapped_column(String(24), nullable=False)
    errors: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    warnings: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    diff_summary: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute
    )

    batch: Mapped[ImportBatch] = relationship(back_populates="rows")


class AuditLog(Base):
    """Append-only audit log (UPDATE and DELETE blocked by PostgreSQL trigger)."""

    __tablename__ = "audit_log"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now_minute, index=True
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    actor_username: Mapped[str | None] = mapped_column(String(64), nullable=True)
    actor_role: Mapped[str | None] = mapped_column(String(32), nullable=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    entity_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    scheme_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True, index=True)
    assignment_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True, index=True)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
