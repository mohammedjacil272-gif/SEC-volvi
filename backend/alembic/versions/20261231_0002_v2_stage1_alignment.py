"""V2 Stage 1 schema/constraint alignment and FR-4 metric views.

Revision ID: 20261231_0002
Revises: 20261229_0001
Create Date: 2026-12-31 00:02:00+00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.metrics.views import (
    DROP_METRIC_VIEWS_SQL,
    V_SCHEME_METRICS_SQL,
    V_SCHEME_STAGE_METRICS_SQL,
)

revision: str = "20261231_0002"
down_revision: Union[str, None] = "20261229_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. stage: repair missing is_active column from 0001 + add name_ar & positive check
    op.add_column(
        "stage",
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
    )
    op.add_column("stage", sa.Column("name_ar", sa.String(length=255), nullable=True))
    op.create_check_constraint(
        "ck_stage_default_standard_days_pos",
        "stage",
        "default_standard_days > 0",
    )

    # 2. scheme_type: add standard_days, Arabic catalog metadata, and positive check
    op.add_column(
        "scheme_type",
        sa.Column("name_ar", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "scheme_type",
        sa.Column(
            "standard_days",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("30"),
        ),
    )
    op.add_column(
        "scheme_type",
        sa.Column(
            "is_sequence_only",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "scheme_type",
        sa.Column("catalog_source", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "scheme_type",
        sa.Column("catalog_notes", sa.Text(), nullable=True),
    )
    op.create_check_constraint(
        "ck_scheme_type_standard_days_pos",
        "scheme_type",
        "standard_days > 0",
    )

    # 3. scheme_type_stage: positive standard_days and sequence_order
    op.create_check_constraint(
        "ck_scheme_type_stage_standard_days_pos",
        "scheme_type_stage",
        "standard_days > 0",
    )
    op.create_check_constraint(
        "ck_scheme_type_stage_seq_pos",
        "scheme_type_stage",
        "sequence_order > 0",
    )

    # 4. scheme: lifecycle_status and normalized composite-key text checks
    op.create_check_constraint(
        "ck_scheme_lifecycle_status",
        "scheme",
        "lifecycle_status IN ('OPEN', 'CLOSED', 'CANCELLED')",
    )
    op.create_check_constraint(
        "ck_scheme_no_normalized",
        "scheme",
        "length(trim(scheme_no)) > 0 AND scheme_no = trim(scheme_no) AND substr(scheme_no, 1, 1) <> ''''",
    )
    op.create_check_constraint(
        "ck_scheme_type_normalized",
        "scheme",
        "length(trim(scheme_type)) > 0 AND scheme_type = trim(scheme_type) AND substr(scheme_type, 1, 1) <> ''''",
    )

    # 5. scheme_assignment: unique (scheme_id, assignment_seq) + status/seq checks
    op.create_unique_constraint(
        "uq_scheme_assignment_seq",
        "scheme_assignment",
        ["scheme_id", "assignment_seq"],
    )
    op.create_check_constraint(
        "ck_scheme_assignment_seq_pos",
        "scheme_assignment",
        "assignment_seq > 0",
    )
    op.create_check_constraint(
        "ck_scheme_assignment_status",
        "scheme_assignment",
        "status IN ('OPEN', 'CLOSED')",
    )

    # 6. scheme_stage: audit provenance columns + temporal/status/standard_days checks
    op.add_column(
        "scheme_stage",
        sa.Column("start_source", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "scheme_stage",
        sa.Column("end_source", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "scheme_stage",
        sa.Column("inserted_by_user_id", sa.Uuid(), nullable=True),
    )
    op.add_column(
        "scheme_stage",
        sa.Column("inserted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_scheme_stage_inserted_by_user_id",
        "scheme_stage",
        "users",
        ["inserted_by_user_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_check_constraint(
        "ck_scheme_stage_standard_days_pos",
        "scheme_stage",
        "standard_days > 0",
    )
    op.create_check_constraint(
        "ck_scheme_stage_status",
        "scheme_stage",
        "status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED', 'CANCELLED')",
    )
    op.create_check_constraint(
        "ck_scheme_stage_end_after_start",
        "scheme_stage",
        "ended_at IS NULL OR (started_at IS NOT NULL AND ended_at >= started_at)",
    )

    # 7. Single-source FR-4 metric views
    op.execute(V_SCHEME_STAGE_METRICS_SQL)
    op.execute(V_SCHEME_METRICS_SQL)


def downgrade() -> None:
    op.execute(DROP_METRIC_VIEWS_SQL)

    op.drop_constraint("ck_scheme_stage_end_after_start", "scheme_stage", type_="check")
    op.drop_constraint("ck_scheme_stage_status", "scheme_stage", type_="check")
    op.drop_constraint("ck_scheme_stage_standard_days_pos", "scheme_stage", type_="check")
    op.drop_constraint("fk_scheme_stage_inserted_by_user_id", "scheme_stage", type_="foreignkey")
    op.drop_column("scheme_stage", "inserted_at")
    op.drop_column("scheme_stage", "inserted_by_user_id")
    op.drop_column("scheme_stage", "end_source")
    op.drop_column("scheme_stage", "start_source")

    op.drop_constraint("ck_scheme_assignment_status", "scheme_assignment", type_="check")
    op.drop_constraint("ck_scheme_assignment_seq_pos", "scheme_assignment", type_="check")
    op.drop_constraint("uq_scheme_assignment_seq", "scheme_assignment", type_="unique")

    op.drop_constraint("ck_scheme_type_normalized", "scheme", type_="check")
    op.drop_constraint("ck_scheme_no_normalized", "scheme", type_="check")
    op.drop_constraint("ck_scheme_lifecycle_status", "scheme", type_="check")

    op.drop_constraint("ck_scheme_type_stage_seq_pos", "scheme_type_stage", type_="check")
    op.drop_constraint("ck_scheme_type_stage_standard_days_pos", "scheme_type_stage", type_="check")

    op.drop_constraint("ck_scheme_type_standard_days_pos", "scheme_type", type_="check")
    op.drop_column("scheme_type", "catalog_notes")
    op.drop_column("scheme_type", "catalog_source")
    op.drop_column("scheme_type", "is_sequence_only")
    op.drop_column("scheme_type", "standard_days")
    op.drop_column("scheme_type", "name_ar")

    op.drop_constraint("ck_stage_default_standard_days_pos", "stage", type_="check")
    op.drop_column("stage", "name_ar")
    op.drop_column("stage", "is_active")
