"""Comprehensive REST API tests for Member 2 layer (auth, RBAC, FR-1..FR-6, admin)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import load_workbook
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.time_utils import format_riyadh, utc_now_minute
from app.db.models import AuditLog, Scheme, SchemeAssignment, SchemeStage, User
from app.importer.service import acquire_commit_lock, release_commit_lock
from tests.conftest import DEFAULT_SEED_PASSWORD, FIXTURES_XLSX_DIR

XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _upload_xlsx(
    client: TestClient,
    endpoint: str,
    file_name: str,
    headers: dict[str, str],
    data_bytes: bytes | None = None,
):
    payload = data_bytes if data_bytes is not None else (FIXTURES_XLSX_DIR / file_name).read_bytes()
    return client.post(
        endpoint,
        files={"file": (file_name, payload, XLSX_MIME)},
        headers=headers,
    )


def _commit_valid(client: TestClient, login_headers) -> dict:
    headers = login_headers("import_op")
    resp = _upload_xlsx(client, "/imports/commit", "valid.xlsx", headers)
    assert resp.status_code == 200, resp.text
    return resp.json()


def _get_scheme_detail_by_key(
    client: TestClient, headers: dict[str, str], scheme_no: str, scheme_type: str
) -> dict:
    lst = client.get(
        "/schemes",
        params={"scheme_no": scheme_no, "scheme_type": scheme_type},
        headers=headers,
    )
    assert lst.status_code == 200, lst.text
    items = lst.json()["items"]
    assert len(items) == 1
    det = client.get(f"/schemes/{items[0]['id']}", headers=headers)
    assert det.status_code == 200, det.text
    return det.json()


# ---------------------------------------------------------------------------
# Auth & RBAC (401 / 403 / 422)
# ---------------------------------------------------------------------------


def test_health_endpoint(api_client: TestClient) -> None:
    resp = api_client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["storage_timezone"] == "UTC"
    assert body["display_timezone"] == "Asia/Riyadh"


def test_auth_login_me_and_401_paths(api_client: TestClient) -> None:
    # Missing token -> 401
    assert api_client.get("/auth/me").status_code == 401
    # Bad token -> 401
    assert (
        api_client.get("/auth/me", headers={"Authorization": "Bearer not-a-jwt"}).status_code
        == 401
    )
    # Wrong password -> 401
    bad = api_client.post("/auth/login", json={"username": "admin", "password": "wrong"})
    assert bad.status_code == 401
    # Missing fields -> 422
    assert api_client.post("/auth/login", json={"username": "admin"}).status_code == 422

    # All 6 RBAC roles can log in and call /auth/me
    expected_roles = {
        "admin": "ADMIN",
        "import_op": "IMPORT_OPERATOR",
        "client_sup": "CLIENT_SUPERVISOR",
        "contractor_a_user": "CONTRACTOR_USER",
        "contractor_a_sup": "CONTRACTOR_SUPERVISOR",
        "viewer": "VIEWER",
    }
    for username, role in expected_roles.items():
        resp = api_client.post(
            "/auth/login",
            json={"username": username, "password": DEFAULT_SEED_PASSWORD},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["token_type"] == "bearer"
        assert "(AST)" in body["expires_at_riyadh"]
        assert body["user"]["role"] == role

        me = api_client.get(
            "/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"}
        )
        assert me.status_code == 200
        assert me.json()["username"] == username
        assert me.json()["role"] == role


def test_import_rbac_and_validation_errors(api_client: TestClient, login_headers) -> None:
    # Unauthenticated -> 401
    assert _upload_xlsx(api_client, "/imports/preview", "valid.xlsx", {}).status_code == 401

    # Non-import roles -> 403
    for role_user in ("client_sup", "contractor_a_user", "contractor_a_sup", "viewer"):
        resp = _upload_xlsx(
            api_client, "/imports/preview", "valid.xlsx", login_headers(role_user)
        )
        assert resp.status_code == 403, f"Expected 403 for {role_user}"

    # Wrong extension -> 422
    op_headers = login_headers("import_op")
    bad_ext = api_client.post(
        "/imports/preview",
        files={"file": ("notes.csv", b"a,b\n1,2\n", "text/csv")},
        headers=op_headers,
    )
    assert bad_ext.status_code == 422

    # Empty file -> 422
    empty = _upload_xlsx(api_client, "/imports/preview", "empty.xlsx", op_headers, b"")
    assert empty.status_code == 422


# ---------------------------------------------------------------------------
# FR-1 Imports: preview, commit, IMP-09 lock/unlock, IMP-10, IMP-12, .xlsx report
# ---------------------------------------------------------------------------


def test_import_preview_commit_history_and_xlsx_report(
    api_client: TestClient, login_headers
) -> None:
    op_headers = login_headers("import_op")
    viewer_headers = login_headers("viewer")

    # Dry-run preview does not create schemes
    prev = _upload_xlsx(api_client, "/imports/preview", "valid.xlsx", op_headers)
    assert prev.status_code == 200
    prev_body = prev.json()
    assert prev_body["mode"] == "DRY_RUN"
    assert prev_body["status"] == "PREVIEWED"
    assert prev_body["created_count"] == 4
    assert "(AST)" in prev_body["created_at_riyadh"]
    assert api_client.get("/schemes", headers=op_headers).json()["total"] == 0

    # Commit valid.xlsx
    committed = _upload_xlsx(api_client, "/imports/commit", "valid.xlsx", op_headers)
    assert committed.status_code == 200
    com_body = committed.json()
    assert com_body["mode"] == "COMMIT"
    assert com_body["status"] == "COMMITTED"
    assert com_body["created_count"] == 4
    assert "(AST)" in com_body["committed_at_riyadh"]

    # Re-preview detects duplicate_file_hash
    prev2 = _upload_xlsx(api_client, "/imports/preview", "valid.xlsx", op_headers)
    assert prev2.status_code == 200
    assert prev2.json()["duplicate_file_hash"] is True
    assert prev2.json()["unchanged_count"] == 4

    # Batch history & detail
    batches = api_client.get("/imports/batches", headers=viewer_headers)
    assert batches.status_code == 200
    assert len(batches.json()) >= 3

    detail = api_client.get(f"/imports/batches/{com_body['id']}", headers=viewer_headers)
    assert detail.status_code == 200
    assert len(detail.json()["rows"]) == 4

    # .xlsx result report download is valid Excel workbook
    report = api_client.get(
        f"/imports/batches/{com_body['id']}/report.xlsx", headers=viewer_headers
    )
    assert report.status_code == 200
    assert XLSX_MIME in report.headers["content-type"]
    wb = load_workbook(BytesIO(report.content))
    assert set(wb.sheetnames) == {"Summary", "Row Results"}
    assert wb["Row Results"].max_row == 5  # header + 4 rows


def test_imp09_lock_returns_409_and_admin_unlock(
    api_client: TestClient, db_session: Session, login_headers
) -> None:
    admin = db_session.scalar(select(User).where(User.username == "admin"))
    op_headers = login_headers("import_op")
    admin_headers = login_headers("admin")

    acquire_commit_lock(db_session, admin)
    db_session.commit()

    lock_status = api_client.get("/imports/lock", headers=op_headers)
    assert lock_status.status_code == 200
    assert lock_status.json()["locked"] is True
    assert lock_status.json()["locked_by"] == "admin"

    # Concurrent operator blocked with 409 Conflict
    blocked = _upload_xlsx(api_client, "/imports/commit", "valid.xlsx", op_headers)
    assert blocked.status_code == 409

    # Non-admin cannot unlock -> 403
    assert (
        api_client.post(
            "/imports/unlock", json={"reason": "try"}, headers=op_headers
        ).status_code
        == 403
    )

    # Admin unlock succeeds and releases lock
    unlocked = api_client.post(
        "/imports/unlock",
        json={"reason": "Stale lock recovery test"},
        headers=admin_headers,
    )
    assert unlocked.status_code == 200
    assert unlocked.json()["locked"] is False

    # Now import_op can commit cleanly
    ok = _upload_xlsx(api_client, "/imports/commit", "valid.xlsx", op_headers)
    assert ok.status_code == 200

    # Verify unlock audit event recorded
    audit = api_client.get(
        "/admin/audit-log",
        params={"action": "IMPORT_LOCK_RELEASED"},
        headers=admin_headers,
    )
    assert audit.status_code == 200
    assert len(audit.json()) == 1


def test_imp10_reassignment_con11_markers_and_imp12_warnings(
    api_client: TestClient, login_headers
) -> None:
    op_headers = login_headers("import_op")
    sup_headers = login_headers("client_sup")
    a_headers = login_headers("contractor_a_user")
    b_headers = login_headers("contractor_b_user")

    _commit_valid(api_client, login_headers)

    # IMP-10: reassign 040/801 from C-ALPHA to C-BETA
    r = _upload_xlsx(api_client, "/imports/commit", "reassign.xlsx", op_headers)
    assert r.status_code == 200
    assert r.json()["reassigned_count"] == 1

    # CON-11 markers on list & detail
    detail = _get_scheme_detail_by_key(api_client, sup_headers, "040", "801")
    assert detail["is_reassigned"] is True
    assert detail["assignment_count"] == 2
    assert detail["reassignment_count"] == 1
    assert detail["reassignment_marker"] == "REASSIGNED (1x)"
    assert detail["prior_assignments_read_only"] is True
    assert len(detail["assignment_history"]) == 2
    assert detail["assignment_history"][0]["is_read_only"] is True
    assert detail["assignment_history"][1]["status"] == "OPEN"
    actions = [e["action"] for e in detail["audit_timeline"]]
    assert "SCHEME_CREATED" in actions
    assert "SCHEME_REASSIGNED" in actions

    # Contractor A can no longer access reassigned scheme (now C-BETA) -> 403
    assert api_client.get(f"/schemes/{detail['id']}", headers=a_headers).status_code == 403
    # Contractor B CAN access it -> 200
    assert api_client.get(f"/schemes/{detail['id']}", headers=b_headers).status_code == 200

    # Early close scheme 040/801 (currently C-BETA), then run closed_cancelled.xlsx and valid.xlsx (C-ALPHA)
    closed = api_client.post(
        f"/schemes/{detail['id']}/early-close",
        json={"reason": "Closed before reassignment file"},
        headers=sup_headers,
    )
    assert closed.status_code == 200

    cancelled_res = _upload_xlsx(api_client, "/imports/commit", "closed_cancelled.xlsx", op_headers)
    assert cancelled_res.status_code == 200
    cancelled_warnings = [w for row in cancelled_res.json()["rows"] for w in row["warnings"]]
    assert "Cancelled / closed in UDS" in cancelled_warnings

    # Re-importing valid.xlsx changes contractor on closed 040/801 (C-BETA -> C-ALPHA) -> IMP-12 warning
    changed_res = _upload_xlsx(api_client, "/imports/commit", "valid.xlsx", op_headers)
    assert changed_res.status_code == 200
    changed_warnings = [w for row in changed_res.json()["rows"] for w in row["warnings"]]
    assert "contractor changed on closed scheme" in changed_warnings


# ---------------------------------------------------------------------------
# FR-2/3/6: Contractor isolation, server clock, parallel gating, bulk,
# CON-07/08, CLS-01..06, CON-05
# ---------------------------------------------------------------------------


def test_contractor_scope_isolation_403_and_server_clock(
    api_client: TestClient, login_headers
) -> None:
    _commit_valid(api_client, login_headers)
    a_headers = login_headers("contractor_a_user")
    b_headers = login_headers("contractor_b_user")
    viewer_headers = login_headers("viewer")

    detail_a = _get_scheme_detail_by_key(api_client, a_headers, "040", "801")
    stages_by_code = {
        s["stage_code"]: s for s in detail_a["assignment_history"][0]["stages"]
    }
    s01_id = stages_by_code["S01"]["id"]

    # Contractor B cannot view or mutate A's scheme -> 403
    assert api_client.get(f"/schemes/{detail_a['id']}", headers=b_headers).status_code == 403
    assert api_client.get(f"/schemes/{detail_a['id']}/metrics", headers=b_headers).status_code == 403
    assert api_client.post(f"/stages/{s01_id}/start", headers=b_headers).status_code == 403

    # Viewer cannot mutate -> 403
    assert api_client.post(f"/stages/{s01_id}/start", headers=viewer_headers).status_code == 403

    # Server clock ignores client_timestamp (AC-19)
    bogus = datetime(2020, 1, 1, 0, 0, tzinfo=timezone.utc).isoformat()
    before = utc_now_minute()
    started = api_client.post(
        f"/stages/{s01_id}/start",
        json={"client_timestamp": bogus, "notes": "Started on site"},
        headers=a_headers,
    )
    after = utc_now_minute()
    assert started.status_code == 200
    started_dt = datetime.fromisoformat(started.json()["started_at"].replace("Z", "+00:00"))
    if started_dt.tzinfo is None:
        started_dt = started_dt.replace(tzinfo=timezone.utc)
    assert before <= started_dt <= after
    assert "(AST)" in started.json()["started_at_riyadh"]

    # Cannot skip ahead to S02 -> 409
    assert (
        api_client.post(
            f"/stages/{stages_by_code['S02']['id']}/start", headers=a_headers
        ).status_code
        == 409
    )

    # S01 -> end-and-next -> S02 -> S05 -> S06 & S07 (parallel!)
    for code, expected_next in [("S01", ["S02"]), ("S02", ["S05"]), ("S05", ["S06", "S07"])]:
        r = api_client.post(
            f"/stages/{stages_by_code[code]['id']}/end-and-next", headers=a_headers
        )
        assert r.status_code == 200, r.text
        assert sorted(s["stage_code"] for s in r.json()["started_next_stages"]) == expected_next

    # Bulk end S06 & S07 together
    bulk = api_client.post(
        "/stages/bulk-action",
        json={
            "action": "END",
            "scheme_stage_ids": [
                stages_by_code["S06"]["id"],
                stages_by_code["S07"]["id"],
                stages_by_code["S01"]["id"],  # already completed -> item failure 409
            ],
        },
        headers=a_headers,
    )
    assert bulk.status_code == 200
    b_body = bulk.json()
    assert b_body["succeeded"] == 2
    assert b_body["failed"] == 1
    assert b_body["results"][2]["status_code"] == 409


def test_con07_con08_con05_and_cls01_to_06(api_client: TestClient, login_headers) -> None:
    _commit_valid(api_client, login_headers)
    a_headers = login_headers("contractor_a_user")
    sup_headers = login_headers("client_sup")
    b_headers = login_headers("contractor_b_user")

    detail = _get_scheme_detail_by_key(api_client, a_headers, "040", "801")
    stages = {s["stage_code"]: s for s in detail["assignment_history"][0]["stages"]}

    # CON-07 insert optional stage S08
    ins = api_client.post(
        f"/schemes/{detail['id']}/stages",
        json={"stage_code": "S08", "sequence_order": 4},
        headers=a_headers,
    )
    assert ins.status_code == 201
    s08_id = ins.json()["id"]
    assert ins.json()["is_inserted"] is True
    assert ins.json()["is_mandatory"] is False

    # CON-08 removing mandatory stage without override -> 409
    assert (
        api_client.post(f"/stages/{stages['S02']['id']}/remove", headers=a_headers).status_code
        == 409
    )
    # Removing optional NOT_STARTED stage succeeds
    rem = api_client.post(f"/stages/{s08_id}/remove", headers=a_headers)
    assert rem.status_code == 200
    assert rem.json()["is_removed"] is True
    assert rem.json()["status"] == "SKIPPED"

    # CON-05 correction request lifecycle
    api_client.post(f"/stages/{stages['S01']['id']}/start", headers=a_headers)
    api_client.post(f"/stages/{stages['S01']['id']}/end", headers=a_headers)

    t_end = utc_now_minute()
    t_start = t_end - timedelta(hours=3)
    # Invalid range -> 422
    bad_cr = api_client.post(
        "/correction-requests",
        json={
            "scheme_stage_id": stages["S01"]["id"],
            "reason": "Bad range",
            "proposed_started_at": t_end.isoformat(),
            "proposed_ended_at": t_start.isoformat(),
        },
        headers=a_headers,
    )
    assert bad_cr.status_code == 422

    # Valid correction request
    cr = api_client.post(
        "/correction-requests",
        json={
            "scheme_stage_id": stages["S01"]["id"],
            "reason": "Actual start was 3h earlier",
            "proposed_started_at": t_start.isoformat(),
            "proposed_ended_at": t_end.isoformat(),
        },
        headers=a_headers,
    )
    assert cr.status_code == 201
    cr_id = cr.json()["id"]

    # Contractor cannot see another contractor's CR
    assert api_client.get("/correction-requests", headers=b_headers).json() == []
    # Contractor cannot resolve CR -> 403
    assert (
        api_client.post(
            f"/correction-requests/{cr_id}/resolve",
            json={"approve": True},
            headers=a_headers,
        ).status_code
        == 403
    )
    # Supervisor resolves CR -> 200
    resolved = api_client.post(
        f"/correction-requests/{cr_id}/resolve",
        json={"approve": True, "review_notes": "Confirmed via dispatch log"},
        headers=sup_headers,
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "APPROVED"

    # CLS-02..06: contractor cannot early-close -> 403
    assert (
        api_client.post(
            f"/schemes/{detail['id']}/early-close",
            json={"reason": "No permission"},
            headers=a_headers,
        ).status_code
        == 403
    )
    # Empty reason -> 422
    assert (
        api_client.post(
            f"/schemes/{detail['id']}/early-close",
            json={"reason": ""},
            headers=sup_headers,
        ).status_code
        == 422
    )
    # Supervisor early close -> 200
    ec = api_client.post(
        f"/schemes/{detail['id']}/early-close",
        json={"reason": "Scope withdrawn"},
        headers=sup_headers,
    )
    assert ec.status_code == 200
    assert ec.json()["lifecycle_status"] == "CLOSED"
    # Double close -> 409
    assert (
        api_client.post(
            f"/schemes/{detail['id']}/early-close",
            json={"reason": "Again"},
            headers=sup_headers,
        ).status_code
        == 409
    )
    # Stage mutation on closed scheme -> 409
    assert (
        api_client.post(f"/stages/{stages['S02']['id']}/start", headers=a_headers).status_code
        == 409
    )

    # CLS-01 auto-close on scheme 2001/440
    detail_2001 = _get_scheme_detail_by_key(api_client, a_headers, "2001", "440")
    ordered_stages = sorted(
        detail_2001["assignment_history"][0]["stages"],
        key=lambda s: s["sequence_order"],
    )
    auto_closed = False
    for st in ordered_stages:
        assert api_client.post(f"/stages/{st['id']}/start", headers=a_headers).status_code == 200
        end_resp = api_client.post(f"/stages/{st['id']}/end", headers=a_headers)
        assert end_resp.status_code == 200
        auto_closed = end_resp.json()["scheme_auto_closed"]
    assert auto_closed is True


# ---------------------------------------------------------------------------
# FR-4/5 Worked & Parallel Examples + Dashboard & Admin Config
# ---------------------------------------------------------------------------


def test_fr4_worked_and_parallel_examples_and_dashboard(
    api_client: TestClient, db_session: Session, login_headers
) -> None:
    _commit_valid(api_client, login_headers)
    sup_headers = login_headers("client_sup")
    a_headers = login_headers("contractor_a_user")
    b_headers = login_headers("contractor_b_user")

    # Seed scheme 040/801 with FR-4 worked example:
    # 4d active + 6d idle + 4d active + 6d idle + 3d active = 11d active, 12d idle, 23d lifecycle
    t0 = datetime(2026, 1, 1, 0, 0, tzinfo=timezone.utc)
    s040 = db_session.scalar(
        select(Scheme).where(Scheme.scheme_no == "040", Scheme.scheme_type == "801")
    )
    a040 = db_session.scalar(
        select(SchemeAssignment).where(SchemeAssignment.scheme_id == s040.id)
    )
    st_map_040 = {s.stage_code: s for s in a040.stages}
    for code, start_d, end_d in [("S01", 0, 4), ("S02", 10, 14), ("S05", 20, 23)]:
        st = st_map_040[code]
        st.status = "COMPLETED"
        st.started_at = t0 + timedelta(days=start_d)
        st.ended_at = t0 + timedelta(days=end_d)

    # Seed scheme 40/801 with parallel example:
    # S01 [0..5] + S02 [2..7] => 7d active (10d effort)
    # 2d idle gap [7..9]
    # S06 [9..12] + S07 [10..12] => 3d active (5d effort)
    # Total: 10d active, 15d effort, 2d idle, 12d lifecycle
    s40 = db_session.scalar(
        select(Scheme).where(Scheme.scheme_no == "40", Scheme.scheme_type == "801")
    )
    a40 = db_session.scalar(
        select(SchemeAssignment).where(SchemeAssignment.scheme_id == s40.id)
    )
    st_map_40 = {s.stage_code: s for s in a40.stages}
    for code, start_d, end_d in [("S01", 0, 5), ("S02", 2, 7), ("S06", 9, 12), ("S07", 10, 12)]:
        st = st_map_40[code]
        st.status = "COMPLETED"
        st.started_at = t0 + timedelta(days=start_d)
        st.ended_at = t0 + timedelta(days=end_d)
    db_session.commit()

    # Check worked example via /schemes/{id}/metrics
    m040 = api_client.get(f"/schemes/{s040.id}/metrics", headers=sup_headers)
    assert m040.status_code == 200
    body040 = m040.json()
    assert body040["metrics"]["active_formatted"] == "11 d 0 h"
    assert body040["metrics"]["idle_formatted"] == "12 d 0 h"
    assert body040["metrics"]["lifecycle_formatted"] == "23 d 0 h"
    assert body040["metrics"]["lifecycle_hours"] == (
        body040["metrics"]["active_hours"] + body040["metrics"]["idle_hours"]
    )
    assert body040["metrics"]["first_started_at_riyadh"] == format_riyadh(t0)
    assert len(body040["idle_gaps"]) == 2

    # Check parallel example via /schemes/{id}/metrics
    m40 = api_client.get(f"/schemes/{s40.id}/metrics", headers=sup_headers)
    assert m40.status_code == 200
    body40 = m40.json()
    assert body40["metrics"]["active_formatted"] == "10 d 0 h"
    assert body40["metrics"]["effort_formatted"] == "15 d 0 h"
    assert body40["metrics"]["idle_formatted"] == "2 d 0 h"
    assert body40["metrics"]["lifecycle_formatted"] == "12 d 0 h"

    # Dashboard endpoints
    kpis = api_client.get("/dashboard/kpis", headers=sup_headers).json()
    assert kpis["total_schemes"] == 4
    assert kpis["display_timezone"] == "Asia/Riyadh"
    assert kpis["idle_exception_scheme_count"] >= 1

    # Contractor scope isolation on dashboard
    a_kpis = api_client.get("/dashboard/kpis", headers=a_headers).json()
    b_kpis = api_client.get("/dashboard/kpis", headers=b_headers).json()
    assert a_kpis["total_schemes"] + b_kpis["total_schemes"] == 4

    assert api_client.get("/dashboard/schemes-by-stage", headers=sup_headers).status_code == 200
    assert api_client.get("/dashboard/avg-stage-duration", headers=sup_headers).status_code == 200
    idle_gaps = api_client.get("/dashboard/idle-gaps", headers=sup_headers).json()
    assert any(g["transition"] == "S01->S02" for g in idle_gaps)
    exceptions = api_client.get(
        "/dashboard/idle-exceptions", params={"threshold_hours": 48}, headers=sup_headers
    ).json()
    assert len(exceptions) >= 2
    assert api_client.get("/dashboard/contractor-comparison", headers=sup_headers).status_code == 200
    assert api_client.get("/dashboard/daily-intake", headers=sup_headers).status_code == 200
    bands = api_client.get("/dashboard/aging-bands", headers=sup_headers).json()
    assert sum(b["count"] for b in bands) == 4

    # Multi-sheet .xlsx dashboard export
    export = api_client.get("/dashboard/export.xlsx", headers=sup_headers)
    assert export.status_code == 200
    assert XLSX_MIME in export.headers["content-type"]
    wb = load_workbook(BytesIO(export.content))
    assert "KPIs" in wb.sheetnames
    assert "Idle Gaps" in wb.sheetnames
    assert "Contractor Comparison" in wb.sheetnames
    assert "Aging Bands" in wb.sheetnames


def test_admin_config_versioned_profiles_templates_and_audited_settings(
    api_client: TestClient, login_headers
) -> None:
    admin_headers = login_headers("admin")
    sup_headers = login_headers("client_sup")
    a_headers = login_headers("contractor_a_user")

    # Non-admin blocked -> 403
    assert api_client.get("/admin/settings", headers=sup_headers).status_code == 403
    assert api_client.get("/admin/audit-log", headers=a_headers).status_code == 403

    # Versioned import_mapping_profile
    profiles = api_client.get("/admin/import-profiles", headers=admin_headers).json()
    default_profile = next(p for p in profiles if p["is_default"])
    v2 = api_client.post(
        f"/admin/import-profiles/{default_profile['id']}/versions",
        json={"header_row_index": 2, "is_default": True},
        headers=admin_headers,
    )
    assert v2.status_code == 201
    assert v2.json()["version"] == 2
    assert v2.json()["name"].endswith("(v2)")
    assert v2.json()["is_default"] is True

    # Stage master create & update
    s_new = api_client.post(
        "/admin/stages",
        json={"code": "S99", "name": "Custom Inspection", "default_standard_days": 3},
        headers=admin_headers,
    )
    assert s_new.status_code == 201
    s_upd = api_client.patch(
        f"/admin/stages/{s_new.json()['id']}",
        json={"default_standard_days": 6},
        headers=admin_headers,
    )
    assert s_upd.status_code == 200
    assert s_upd.json()["default_standard_days"] == 6

    # Scheme type & template stages replace
    st_new = api_client.post(
        "/admin/scheme-types",
        json={"code": "999", "name": "Test Custom Type"},
        headers=admin_headers,
    )
    assert st_new.status_code == 201
    tpl = api_client.put(
        f"/admin/scheme-types/{st_new.json()['id']}/template-stages",
        json=[
            {"stage_code": "S01", "sequence_order": 1},
            {"stage_code": "S99", "sequence_order": 2, "is_mandatory": False},
        ],
        headers=admin_headers,
    )
    assert tpl.status_code == 200
    assert [t["stage_code"] for t in tpl.json()["template_stages"]] == ["S01", "S99"]

    # Audited system_setting override
    override = api_client.put(
        "/admin/settings/idle_exception_threshold_hours",
        json={"value": {"hours": 72}, "reason": "Updated SLA threshold"},
        headers=admin_headers,
    )
    assert override.status_code == 200
    assert override.json()["value"]["hours"] == 72

    # Confirm audit log captured the override
    audit = api_client.get(
        "/admin/audit-log",
        params={"entity_type": "system_setting", "entity_id": "idle_exception_threshold_hours"},
        headers=admin_headers,
    )
    assert audit.status_code == 200
    assert len(audit.json()) == 1
    assert audit.json()[0]["details"]["reason"] == "Updated SLA threshold"


# ---------------------------------------------------------------------------
# Hardening: upload size guard, login rate limit, lock contention, SQL scoping
# ---------------------------------------------------------------------------


def test_upload_oversized_file_returns_413(
    api_client: TestClient,
    login_headers,
    monkeypatch,
) -> None:
    from app.core.config import get_settings

    monkeypatch.setenv("MAX_UPLOAD_BYTES", "64")
    get_settings.cache_clear()
    try:
        headers = login_headers("import_op")
        oversized = b"X" * 128
        for endpoint in ("/imports/preview", "/imports/commit"):
            resp = _upload_xlsx(api_client, endpoint, "big.xlsx", headers, data_bytes=oversized)
            assert resp.status_code == 413, resp.text
            assert "exceeds maximum allowed size" in resp.json()["detail"]
    finally:
        get_settings.cache_clear()


def test_login_rate_limit_returns_429(
    api_client: TestClient,
    monkeypatch,
) -> None:
    from app.api.auth import reset_login_rate_limiter
    from app.core.config import get_settings

    monkeypatch.setenv("LOGIN_RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("LOGIN_RATE_LIMIT_MAX_ATTEMPTS", "2")
    monkeypatch.setenv("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "60")
    get_settings.cache_clear()
    reset_login_rate_limiter()
    try:
        for _ in range(2):
            r = api_client.post("/auth/login", json={"username": "admin", "password": "wrong"})
            assert r.status_code == 401

        blocked = api_client.post("/auth/login", json={"username": "admin", "password": "wrong"})
        assert blocked.status_code == 429
        assert "Retry-After" in blocked.headers
    finally:
        reset_login_rate_limiter()
        get_settings.cache_clear()


def test_postgres_nowait_operational_error_maps_to_import_lock_409(
    api_client: TestClient,
    db_session: Session,
    login_headers,
    monkeypatch,
) -> None:
    from sqlalchemy.exc import OperationalError

    headers = login_headers("import_op")
    orig_scalar = db_session.scalar

    def _raise_lock_contention(stmt, *args, **kwargs):
        if "system_setting" in str(stmt):
            raise OperationalError(
                "SELECT ... FOR UPDATE NOWAIT", {}, Exception("could not obtain lock")
            )
        return orig_scalar(stmt, *args, **kwargs)

    monkeypatch.setattr(db_session, "scalar", _raise_lock_contention)
    resp = _upload_xlsx(api_client, "/imports/commit", "valid.xlsx", headers)
    assert resp.status_code == 409, resp.text
    assert "concurrent operation" in resp.json()["detail"]


def test_list_schemes_and_dashboard_sql_filtering_and_scoping(
    api_client: TestClient,
    login_headers,
) -> None:
    _commit_valid(api_client, login_headers)
    op_headers = login_headers("import_op")
    # Reassign one scheme to C-BETA
    r_re = _upload_xlsx(api_client, "/imports/commit", "reassign.xlsx", op_headers)
    assert r_re.status_code == 200

    admin_headers = login_headers("admin")
    # Filter by contractor_code=C-BETA and reassigned_only=true
    reassigned = api_client.get(
        "/schemes",
        params={"contractor_code": "C-BETA", "reassigned_only": "true"},
        headers=admin_headers,
    )
    assert reassigned.status_code == 200
    assert reassigned.json()["total"] >= 1
    assert all(item["is_reassigned"] for item in reassigned.json()["items"])

    # Search filter + pagination
    searched = api_client.get(
        "/schemes",
        params={"search": "040", "limit": 1, "offset": 0},
        headers=admin_headers,
    )
    assert searched.status_code == 200
    assert len(searched.json()["items"]) <= 1

    # Contractor B user only sees C-BETA schemes in both /schemes and /dashboard/kpis
    b_headers = login_headers("contractor_b_user")
    b_schemes = api_client.get("/schemes", headers=b_headers)
    assert b_schemes.status_code == 200
    assert b_schemes.json()["total"] >= 1
    assert all(item["current_contractor_code"] == "C-BETA" for item in b_schemes.json()["items"])

    b_kpis = api_client.get("/dashboard/kpis", headers=b_headers)
    assert b_kpis.status_code == 200
    assert b_kpis.json()["total_schemes"] == b_schemes.json()["total"]


def test_api_early_close_contractor_supervisor_rbac(
    api_client: TestClient,
    login_headers,
) -> None:
    _commit_valid(api_client, login_headers)
    a_sup_headers = login_headers("contractor_a_sup")
    a_user_headers = login_headers("contractor_a_user")
    op_headers = login_headers("import_op")

    # Non-supervisor role gets 403
    detail_040 = _get_scheme_detail_by_key(api_client, a_sup_headers, "040", "801")
    assert (
        api_client.post(
            f"/schemes/{detail_040['id']}/early-close",
            json={"reason": "Not supervisor"},
            headers=a_user_headers,
        ).status_code
        == 403
    )

    # Same-company CONTRACTOR_SUPERVISOR gets 200
    ok = api_client.post(
        f"/schemes/{detail_040['id']}/early-close",
        json={"reason": "Approved contractor early close"},
        headers=a_sup_headers,
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["lifecycle_status"] == "CLOSED"

    # Cross-company CONTRACTOR_SUPERVISOR gets 403 on an open C-BETA scheme
    beta_schemes = api_client.get(
        "/schemes",
        params={"contractor_code": "C-BETA", "lifecycle_status": "OPEN"},
        headers=op_headers,
    ).json()["items"]
    assert len(beta_schemes) >= 1
    beta_scheme_id = beta_schemes[0]["id"]
    assert (
        api_client.post(
            f"/schemes/{beta_scheme_id}/early-close",
            json={"reason": "Cross-company attempt"},
            headers=a_sup_headers,
        ).status_code
        == 403
    )
