"""Unit tests for idempotent seeding and Arabic UDS reference catalog normalization."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import SchemeStage, SchemeType, Stage, SystemSetting
from app.seeds.seed_data import seed_all
from app.seeds.uds_catalog import normalize_uds_arabic_label


def test_normalize_uds_arabic_label_cleans_punctuation_and_tokens() -> None:
    assert normalize_uds_arabic_label(".الرفع المساحى 440", code="440") == "الرفع المساحى"
    assert normalize_uds_arabic_label(")تسليم مفتاح )تمويل خارجي 480", code="480") == "تسليم مفتاح تمويل خارجي"
    assert normalize_uds_arabic_label("ايصال سريع ٧Mتركيب محطة ش ارضية 804", code="804") == "ايصال سريع MV تركيب محطة ش ارضية"
    assert normalize_uds_arabic_label("ايصال سريع اVتمديد شبكة هوائية 803", code="803") == "ايصال سريع LV تمديد شبكة هوائية"
    assert normalize_uds_arabic_label("رفض\u200bالمقاول لبيانات الشهادة   ") == "رفضالمقاول لبيانات الشهادة"


def test_seed_all_is_idempotent_and_tracks_uds_catalog_anomalies(db_session: Session) -> None:
    before_types = db_session.scalar(select(func.count(SchemeType.id)))
    before_stages = db_session.scalar(select(func.count(Stage.id)))
    seed_all(db_session)
    after_types = db_session.scalar(select(func.count(SchemeType.id)))
    after_stages = db_session.scalar(select(func.count(Stage.id)))

    assert before_types == after_types
    assert before_stages == after_stages

    # Verify sequence-only codes are explicitly flagged
    seq_only = set(
        db_session.scalars(
            select(SchemeType.code).where(SchemeType.is_sequence_only.is_(True))
        ).all()
    )
    assert seq_only == {"405", "442", "460", "360", "341", "342", "334"}

    # Verify all seeded templates remain explicitly flagged as temporary pending Q1 sign-off
    non_temp = db_session.scalar(
        select(func.count(SchemeType.id)).where(SchemeType.is_temporary_template.is_(False))
    )
    assert non_temp == 0

    meta = db_session.scalar(
        select(SystemSetting).where(SystemSetting.key == "uds_reference_catalog_metadata")
    )
    assert meta is not None
    assert "156" in meta.value["undeclared_action_codes"]
    assert "405" in meta.value["sequence_only_scheme_types"]
    assert "shifted_405_header_note" in meta.value
    assert meta.value["is_temporary_template"] is True


def test_stage_snapshot_immutability_stg14(db_session: Session) -> None:
    """Changing Stage master defaults does not mutate existing SchemeStage snapshots (STG-14)."""
    from app.core.time_utils import utc_now_minute
    from app.db.models import Scheme, SchemeAssignment

    stage = db_session.scalar(select(Stage).where(Stage.code == "S03"))
    assert stage is not None
    orig_days = stage.default_standard_days
    orig_mandatory = stage.default_is_mandatory

    scheme = Scheme(scheme_no="STG14-001", scheme_type="801", lifecycle_status="OPEN")
    db_session.add(scheme)
    db_session.flush()

    asgn = SchemeAssignment(
        scheme_id=scheme.id,
        contractor_code="C-ALPHA",
        contractor_name="Alpha Power Contracting Co.",
        assignment_seq=1,
        status="OPEN",
        assigned_at=utc_now_minute(),
    )
    db_session.add(asgn)
    db_session.flush()

    snap_stage = SchemeStage(
        assignment_id=asgn.id,
        stage_id=stage.id,
        stage_code=stage.code,
        stage_name=stage.name,
        sequence_order=1,
        standard_days=stage.default_standard_days,
        is_mandatory=stage.default_is_mandatory,
        status="NOT_STARTED",
    )
    db_session.add(snap_stage)
    db_session.flush()

    # Mutate master
    stage.default_standard_days = orig_days + 10
    stage.default_is_mandatory = not orig_mandatory
    db_session.flush()

    db_session.refresh(snap_stage)
    assert snap_stage.standard_days == orig_days
    assert snap_stage.is_mandatory == orig_mandatory
