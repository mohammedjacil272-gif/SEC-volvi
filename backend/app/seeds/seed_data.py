"""Idempotent seed script for stages S01-S31, temporary scheme types, settings, and users."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import UserRole, hash_password
from app.db.models import (
    Contractor,
    ImportMappingProfile,
    SchemeType,
    SchemeTypeStage,
    Stage,
    SystemSetting,
    User,
)
from app.db.session import get_session_factory

STAGES_S01_S31: list[tuple[str, str, int, bool, str]] = [
    ("S01", "Scheme Received & Registered", 2, True, "Initiation"),
    ("S02", "Site Survey & Verification", 5, True, "Survey"),
    ("S03", "GIS / CAD Preliminary Layout", 5, True, "Design"),
    ("S04", "Load & Voltage Drop Calculation", 4, True, "Design"),
    ("S05", "Design Review & Approval", 5, True, "Design"),
    ("S06", "Municipality / Road Permit Application", 10, True, "Permits"),
    ("S07", "Third-Party Utility NOC", 10, True, "Permits"),
    ("S08", "Traffic Diversion Permit", 7, False, "Permits"),
    ("S09", "Material Requisition Submitted", 3, True, "Procurement"),
    ("S10", "Material Allocation & Issuance", 7, True, "Procurement"),
    ("S11", "Substation / RMU Pad Civil Works", 10, False, "Civil"),
    ("S12", "Trench Excavation", 7, True, "Civil"),
    ("S13", "Duct & Warning Tape Installation", 5, True, "Civil"),
    ("S14", "MV Cable Laying", 5, True, "Electrical"),
    ("S15", "LV Cable Laying", 5, True, "Electrical"),
    ("S16", "MV Cable Jointing & Termination", 4, True, "Electrical"),
    ("S17", "LV Distribution Pillar / Feeder Installation", 4, True, "Electrical"),
    ("S18", "Transformer / RMU Erection", 5, False, "Equipment"),
    ("S19", "Earthing & Bonding Installation", 3, True, "Equipment"),
    ("S20", "Backfilling & Compaction", 4, True, "Civil"),
    ("S21", "Asphalt / Surface Reinstatement", 7, True, "Civil"),
    ("S22", "Insulation & Hi-Pot Testing", 3, True, "Testing"),
    ("S23", "Protection & Relay Testing", 3, False, "Testing"),
    ("S24", "Pre-Commissioning Inspection", 3, True, "Testing"),
    ("S25", "Outage / Shutdown Coordination", 5, True, "Commissioning"),
    ("S26", "Tie-In & Energization", 2, True, "Commissioning"),
    ("S27", "Load Transfer & Balancing", 2, False, "Commissioning"),
    ("S28", "Site Snagging & Rectification", 5, True, "Handover"),
    ("S29", "As-Built Drawings Submission", 5, True, "Handover"),
    ("S30", "GIS As-Built Update", 4, True, "Handover"),
    ("S31", "Final Acceptance & Scheme Handover", 3, True, "Handover"),
]

# Temporary scheme types: 801, 802, 440, 901-912
SCHEME_TYPE_CODES: list[tuple[str, str]] = [
    ("801", "Temporary Template 801 - MV/LV Underground Extension"),
    ("802", "Temporary Template 802 - New Substation / RMU"),
    ("440", "Temporary Template 440 - Service Connection / Reinforcement"),
    *[
        (str(code), f"Temporary Template {code} - UDS Scheme Type {code}")
        for code in range(901, 913)
    ],
]

# Default stage sequence per scheme_type: (stage_code, sequence_order, parallel_group)
DEFAULT_TEMPLATE_SEQUENCES: dict[str, list[tuple[str, int, str | None]]] = {
    "801": [
        ("S01", 1, None),
        ("S02", 2, None),
        ("S05", 3, None),
        ("S06", 4, "PERMITS"),
        ("S07", 4, "PERMITS"),
        ("S10", 5, None),
        ("S12", 6, None),
        ("S14", 7, None),
        ("S16", 8, None),
        ("S22", 9, None),
        ("S26", 10, None),
        ("S29", 11, None),
        ("S31", 12, None),
    ],
    "802": [
        ("S01", 1, None),
        ("S02", 2, None),
        ("S05", 3, None),
        ("S06", 4, None),
        ("S11", 5, "SUB_PREP"),
        ("S12", 5, "SUB_PREP"),
        ("S18", 6, None),
        ("S19", 7, None),
        ("S22", 8, None),
        ("S24", 9, None),
        ("S26", 10, None),
        ("S31", 11, None),
    ],
    "440": [
        ("S01", 1, None),
        ("S02", 2, None),
        ("S06", 3, None),
        ("S12", 4, None),
        ("S15", 5, None),
        ("S17", 6, None),
        ("S22", 7, None),
        ("S26", 8, None),
        ("S31", 9, None),
    ],
}

GENERIC_900_SEQUENCE: list[tuple[str, int, str | None]] = [
    ("S01", 1, None),
    ("S02", 2, None),
    ("S05", 3, None),
    ("S06", 4, None),
    ("S12", 5, None),
    ("S14", 6, None),
    ("S22", 7, None),
    ("S26", 8, None),
    ("S31", 9, None),
]


def seed_stages(db: Session) -> dict[str, Stage]:
    """Idempotently seed stages S01-S31."""
    stages_by_code: dict[str, Stage] = {}
    for code, name, std_days, is_mandatory, category in STAGES_S01_S31:
        stage = db.scalar(select(Stage).where(Stage.code == code))
        if stage is None:
            stage = Stage(
                code=code,
                name=name,
                default_standard_days=std_days,
                default_is_mandatory=is_mandatory,
                category=category,
            )
            db.add(stage)
            db.flush()
        stages_by_code[code] = stage
    return stages_by_code


def seed_scheme_types(db: Session, stages_by_code: dict[str, Stage]) -> None:
    """Idempotently seed temporary scheme_type templates and their stage mappings."""
    for code, name in SCHEME_TYPE_CODES:
        st = db.scalar(select(SchemeType).where(SchemeType.code == code))
        if st is None:
            st = SchemeType(
                code=code,
                name=name,
                is_temporary_template=True,
                is_active=True,
            )
            db.add(st)
            db.flush()

        sequence = DEFAULT_TEMPLATE_SEQUENCES.get(code, GENERIC_900_SEQUENCE)
        for stage_code, seq_order, parallel_group in sequence:
            stage = stages_by_code[stage_code]
            existing = db.scalar(
                select(SchemeTypeStage).where(
                    SchemeTypeStage.scheme_type_id == st.id,
                    SchemeTypeStage.stage_id == stage.id,
                )
            )
            if existing is None:
                db.add(
                    SchemeTypeStage(
                        scheme_type_id=st.id,
                        stage_id=stage.id,
                        sequence_order=seq_order,
                        parallel_group=parallel_group,
                        standard_days=stage.default_standard_days,
                        is_mandatory=stage.default_is_mandatory,
                    )
                )
    db.flush()


def seed_system_settings(db: Session) -> None:
    """Idempotently seed Phase 1 system_setting defaults."""
    defaults: list[tuple[str, dict, str]] = [
        ("storage_timezone", {"value": "UTC"}, "Canonical database storage timezone"),
        ("display_timezone", {"value": "Asia/Riyadh"}, "UI and report display timezone"),
        (
            "import_commit_lock",
            {"locked": False, "locked_by": None, "locked_at": None},
            "IMP-09 single-operator import commit lock",
        ),
        (
            "auto_close_on_all_mandatory_done",
            {"enabled": True},
            "CLS-01 auto-close scheme when all mandatory stages complete",
        ),
    ]
    for key, value, desc in defaults:
        if db.scalar(select(SystemSetting).where(SystemSetting.key == key)) is None:
            db.add(SystemSetting(key=key, value=value, description=desc))
    db.flush()


def seed_import_mapping_profile(db: Session) -> None:
    """Idempotently seed default placeholder import_mapping_profile."""
    name = "Default UDS Excel Profile"
    if db.scalar(select(ImportMappingProfile).where(ImportMappingProfile.name == name)) is None:
        db.add(
            ImportMappingProfile(
                name=name,
                is_default=True,
                is_active=True,
                header_row_index=1,
                column_map={
                    "scheme_no": "Scheme No",
                    "scheme_type": "Scheme Type",
                    "contractor_code": "Contractor Code",
                    "contractor_name": "Contractor Name",
                    "title": "Title",
                    "location": "Location",
                    "uds_status": "UDS Status",
                },
                closed_status_values=["CLOSED", "COMPLETED", "ENERGIZED"],
                cancelled_status_values=["CANCELLED", "CANCELED"],
            )
        )
        db.flush()


def seed_contractors_and_users(db: Session) -> None:
    """Idempotently seed sample contractors and test users for all Phase 1 roles."""
    settings = get_settings()
    pw_hash = hash_password(settings.seed_default_password)

    contractors_spec = [
        ("C-ALPHA", "Alpha Power Contracting Co."),
        ("C-BETA", "Beta Grid Services Ltd."),
    ]
    contractors_by_code: dict[str, Contractor] = {}
    for code, name in contractors_spec:
        c = db.scalar(select(Contractor).where(Contractor.code == code))
        if c is None:
            c = Contractor(code=code, name=name, is_active=True)
            db.add(c)
            db.flush()
        contractors_by_code[code] = c

    users_spec: list[tuple[str, str, str, str, str | None]] = [
        ("admin", "admin@uds.local", "System Admin", UserRole.ADMIN.value, None),
        (
            "import_op",
            "import.operator@uds.local",
            "Import Operator",
            UserRole.IMPORT_OPERATOR.value,
            None,
        ),
        (
            "client_sup",
            "client.supervisor@uds.local",
            "Client Supervisor",
            UserRole.CLIENT_SUPERVISOR.value,
            None,
        ),
        (
            "contractor_a_user",
            "contractor.a.user@uds.local",
            "Alpha Contractor User",
            UserRole.CONTRACTOR_USER.value,
            "C-ALPHA",
        ),
        (
            "contractor_a_sup",
            "contractor.a.supervisor@uds.local",
            "Alpha Contractor Supervisor",
            UserRole.CONTRACTOR_SUPERVISOR.value,
            "C-ALPHA",
        ),
        (
            "contractor_b_user",
            "contractor.b.user@uds.local",
            "Beta Contractor User",
            UserRole.CONTRACTOR_USER.value,
            "C-BETA",
        ),
        ("viewer", "viewer@uds.local", "Read-Only Viewer", UserRole.VIEWER.value, None),
    ]

    for username, email, full_name, role, contractor_code in users_spec:
        if db.scalar(select(User).where(User.username == username)) is None:
            contractor_id = (
                contractors_by_code[contractor_code].id if contractor_code else None
            )
            db.add(
                User(
                    username=username,
                    email=email,
                    full_name=full_name,
                    role=role,
                    contractor_id=contractor_id,
                    password_hash=pw_hash,
                    is_active=True,
                )
            )
    db.flush()


def seed_all(db: Session) -> None:
    """Run all idempotent Phase 1 seeders."""
    stages = seed_stages(db)
    seed_scheme_types(db, stages)
    seed_system_settings(db)
    seed_import_mapping_profile(db)
    seed_contractors_and_users(db)
    db.commit()


def main() -> None:
    """CLI entrypoint for running idempotent seeds."""
    session_local = get_session_factory()
    with session_local() as db:
        seed_all(db)
    print("Phase 1 seed completed successfully.")


if __name__ == "__main__":
    main()
