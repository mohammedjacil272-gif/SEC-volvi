# Repository Audit Report — `SEC-project`

**Target:** `C:\Users\moham\Desktop\SEC-project` (focusing on `backend/`, migrations, handoff docs, and `tests/`)
**Confidence Legend:** `[Verified from repo]` | `[Inferred from code]` | `[Needs runtime check]`

---

## 1. Original Plan

The repository implements **Phase 1 of the UDS Scheme Import, Stage Tracking & Live Dashboard** system, structured as a multi-member relay (`Member 1 -> Member 2 -> Member 3`):

- **Intended Architecture & Stack** `[Verified from repo]`:
  - **Database:** PostgreSQL 16 (`docker-compose.yml`, service `postgres`, container `uds-phase1-postgres`, `TZ: UTC`, `PGTZ: UTC`), managed via SQLAlchemy 2.0 ORM (`backend/app/db/models.py`) and Alembic (`backend/alembic/env.py`, `backend/alembic/versions/20261229_0001_initial_phase1_schema.py`).
  - **Backend:** FastAPI + Uvicorn (`backend/pyproject.toml`, `backend/app/main.py`) with Pydantic Settings (`backend/app/core/config.py`), Argon2id password hashing + HS256 JWT (`backend/app/core/security.py`), `openpyxl` for `.xlsx` import/export (`backend/app/importer/service.py`, `backend/app/api/imports.py`, `backend/app/api/metrics.py`).
  - **Frontend:** Reserved React / Vite / TypeScript SPA in `frontend/` (`KNOWN_GAPS.md`, `HANDOFF_MEMBER_3.md`), expecting dev CORS on `http://localhost:5173` and `http://127.0.0.1:5173` (`backend/app/main.py`).
- **Core Functional Requirements & Invariants** `[Verified from repo]`:
  - **FR-1 (Excel Import):** Text-preserving normalization (`normalize_key_part`, `normalize_text` in `backend/app/importer/normalizer.py` so `"040"` != `"40"`), SHA-256 file hash checks (`compute_sha256`), dry-run preview vs. commit (`run_import`), IMP-09 single-operator commit lock (`acquire_commit_lock` / `release_commit_lock` via `SystemSetting` key `import_commit_lock`), IMP-10 contractor reassignment closing prior assignment as `is_read_only=True`, and IMP-12/CLS-05 warnings on closed/cancelled schemes (`backend/app/importer/service.py`, `HANDOFF_MEMBER_2.md`).
  - **FR-2 / FR-3 / FR-6 (Stage Lifecycle & Closing):** Server-clock-only transitions (`start_stage`, `end_stage`, `end_and_next_stage` ignoring `client_timestamp` per AC-19), parallel step gating by `sequence_order` / `parallel_group` (`_check_prior_gating`), CON-07/CON-08 `insert_stage` / `remove_stage`, CON-05 `CorrectionRequest` workflow (`create_correction_request`, `review_correction_request`), CLS-01 auto-close (`_maybe_auto_close_scheme`), and CLS-02..06 `early_close_scheme` (`backend/app/stages/state_machine.py`).
  - **FR-4 / FR-5 (Metrics & Dashboard):** 24-hour calendar-time interval-union math (`merge_intervals`, `compute_interval_metrics`, `compute_assignment_metrics` in `backend/app/metrics/calculator.py`) so `Lifecycle = Active + Idle` without double-counting parallel stages; UTC storage (`utc_now_minute`) with `Asia/Riyadh` display formatting (`format_riyadh`, `to_riyadh` in `backend/app/core/time_utils.py`).
  - **RBAC & Auditability:** 6 roles (`UserRole` in `backend/app/core/security.py`), strict cross-contractor isolation (`assert_contractor_scope`), and append-only `audit_log` (`record_audit_event` in `backend/app/audit/writer.py`) enforced in PostgreSQL by trigger `trg_audit_log_immutable` (`backend/alembic/versions/20261229_0001_initial_phase1_schema.py`).
- **Milestones (Git History)** `[Verified from repo]`:
  - Commit `7c12657` (`chore(relay): complete member 1 foundation and handoff doc`): Schema, Alembic migration, seeds, fixtures (`fixtures/xlsx/`), core importer/stages/metrics/audit modules, and `HANDOFF_MEMBER_2.md` / `KNOWN_GAPS.md`.
  - Commit `bc52d90` (`Complete Member 2 API layer, RBAC, FR-1/3/4/5/6 endpoints, Postgres tests, and HANDOFF_MEMBER_3.md`): FastAPI routers, JWT/RBAC dependencies, `backend/.gitignore`, `pyproject.toml` packaging fix, Postgres integration tests, and `HANDOFF_MEMBER_3.md`.

---

## 2. Current Stage

The repository has **completed Member 1 (Core Foundation) and Member 2 (REST API, RBAC, Packaging, and Backend Tests)** and is currently at the **start of Member 3 (Frontend & Pre-Production Hardening)** `[Verified from repo]`:

- **Implemented & Wired Up** `[Verified from repo]`:
  - **Database & Migrations:** 15 tables, `uq_scheme_no_type`, `ix_one_open_assignment_per_scheme`, and `trg_audit_log_immutable` in `backend/alembic/versions/20261229_0001_initial_phase1_schema.py` matching `backend/app/db/models.py`. Idempotent seeding in `backend/app/seeds/seed_data.py` (`seed_all`).
  - **FastAPI App & Routers (`backend/app/main.py` -> `create_app`):**
    - `GET /health` (`app.main.health_check`)
    - Auth (`backend/app/api/auth.py`): `POST /auth/login` (`login`), `GET /auth/me` (`get_me`), JWT + RBAC deps (`get_current_user`, `require_roles` in `backend/app/api/deps.py`).
    - Imports (`backend/app/api/imports.py`): `GET /imports/lock`, `POST /imports/unlock`, `POST /imports/preview`, `POST /imports/commit`, `GET /imports/batches`, `GET /imports/batches/{batch_id}`, `GET /imports/batches/{batch_id}/report.xlsx`.
    - Schemes (`backend/app/api/schemes.py`): `GET /schemes`, `GET /schemes/{scheme_id}`, `GET /schemes/{scheme_id}/metrics`, `POST /schemes/{scheme_id}/stages`, `POST /schemes/{scheme_id}/early-close`.
    - Stages (`backend/app/api/stages.py`): `POST /stages/{scheme_stage_id}/start`, `POST /stages/{scheme_stage_id}/end`, `POST /stages/{scheme_stage_id}/end-and-next`, `POST /stages/bulk-action`, `POST /stages/{scheme_stage_id}/remove`.
    - Corrections (`backend/app/api/corrections.py`): `GET /correction-requests`, `POST /correction-requests`, `POST /correction-requests/{request_id}/resolve`.
    - Dashboard & Exports (`backend/app/api/metrics.py`): `GET /dashboard/kpis`, `schemes-by-stage`, `avg-stage-duration`, `idle-gaps`, `idle-exceptions`, `contractor-comparison`, `daily-intake`, `aging-bands`, `export.xlsx`.
    - Admin (`backend/app/api/admin.py`): Versioned `import-profiles` (`/versions`), `stages` CRUD, `scheme-types` + `template-stages`, `settings` override, `audit-log` query.
  - **No Stubs Found in Backend:** Regex scan across `backend/app/**/*.py` and `backend/tests/*.py` found zero `TODO`, `FIXME`, `NotImplementedError`, or `pass` stubs `[Verified from repo]`.
- **Not Yet Implemented** `[Verified from repo]`:
  - `frontend/` contains only an empty `frontend/src` directory (no `package.json`, no React/Vite/TS source files).
  - No CI/CD pipeline files (`.github/workflows/` absent) `[Verified from repo]`.

---

## 3. Remaining Work

1. **Frontend Application (`frontend/`)** `[Verified from repo]`:
   - Initialize Vite + React + TypeScript project in `frontend/`; implement JWT auth (`/auth/login`, `/auth/me`), role-gated navigation, dry-run Excel diff preview/commit UI (`/imports/preview`, `/imports/commit`), scheme tracker with CON-11 reassignment badges, stage action controls, CON-05 correction request modal, Admin configuration UI, and `Asia/Riyadh` analytics dashboards.
2. **Production Reference Data & Secrets** `[Verified from repo]`:
   - Replace temporary `scheme_type` templates (`801`, `802`, `440`, `901`-`912` with `is_temporary_template=True` in `backend/app/seeds/seed_data.py`) and `"Default UDS Excel Profile"` (`KNOWN_GAPS.md`, `HANDOFF_MEMBER_3.md`).
   - Rotate `JWT_SECRET_KEY=CHANGE_ME_BEFORE_PRODUCTION` and `SEED_DEFAULT_PASSWORD=ChangeMe!Phase1Dev` in `.env.example` / deployment secrets.
3. **Deployment, CI/CD, and Config Hardening** `[Verified from repo]`:
   - Add CI workflow (linting, unit/API tests, PostgreSQL 16 service container for `alembic upgrade head` + `-m postgres` tests).
   - Add production WSGI/ASGI process config (e.g., backend `Dockerfile`, reverse-proxy TLS, production CORS allowlist since `backend/app/main.py` disables `CORSMiddleware` when `app_env.lower() == "production"`).
4. **Live PostgreSQL Verification in Current Environment** `[Needs runtime check]`:
   - `tests/test_postgres_integration.py` skipped in this session because `TEST_POSTGRES_URL` / `DATABASE_URL` were not set; `alembic upgrade head`, `seed_data`, and live Postgres tests must be run against `uds-phase1-postgres` whenever validating on a target host.

---

## 4. Progress Quality & Future Failure Risks

Overall backend code quality is high: clean separation of concerns, consistent UTC/Riyadh handling, thorough audit logging, and explicit state-machine/RBAC guards. Key failure risks to address before production:

1. **IMP-09 Commit Lock Concurrency & Visibility (`backend/app/importer/service.py`)** `[Verified from repo]` / `[Inferred from code]`:
   - `acquire_commit_lock` uses `.with_for_update()` (ignored by SQLite) and sets `locked=True` inside the *same* uncommitted transaction that `run_import` later commits—and `finally` calls `release_commit_lock` in that same transaction before `db.commit()`. Consequently, on PostgreSQL, a concurrent `commit_import` blocks on the row lock until the first finishes (rather than immediately returning `409 Conflict`), and `ImportLockError` (`409`) only triggers if a lock was committed in a prior transaction (or left stale).
   - If `setting is None` (e.g., unseeded DB), `.with_for_update()` locks 0 rows, risking a race `IntegrityError` on `system_setting.key`.
   - No automatic TTL exists on `import_commit_lock`; stale locks require manual `POST /imports/unlock`.
2. **In-Memory Full-Table Loads & Unbounded File Uploads (`backend/app/api/schemes.py`, `backend/app/api/metrics.py`, `backend/app/api/imports.py`)** `[Verified from repo]`:
   - `list_schemes` (`backend/app/api/schemes.py`) and `_load_scoped_schemes` (`backend/app/api/metrics.py`) load **all** `Scheme` rows with eager `assignments` and `stages` into Python memory before filtering/aggregating/paginating. This will degrade under large scheme counts.
   - `_read_upload` (`backend/app/api/imports.py`) executes `await file.read()` with no maximum byte size limit, risking OOM on oversized `.xlsx` uploads.
3. **Auth / JWT / Argon2 Edge Cases (`backend/app/core/security.py`, `backend/app/api/auth.py`)** `[Verified from repo]`:
   - No rate limiting or account lockout on `POST /auth/login` (Argon2id verification is CPU/memory-intensive, making unthrottled login endpoints vulnerable to DoS/brute-force).
   - No token revocation/blocklist or refresh-token mechanism (JWTs remain valid for `jwt_expire_minutes=480` even if role changes, though `get_current_user` checks `user.is_active` in DB).
   - `CHANGE_ME_BEFORE_PRODUCTION` is only blocked when `APP_ENV=production`; staging/dev deployments with default `.env` still sign tokens with the public placeholder.
4. **SQLite vs. PostgreSQL Parity Drift (`backend/tests/conftest.py`, `backend/app/db/models.py`)** `[Verified from repo]`:
   - Unit/API tests run on in-memory SQLite (`Base.metadata.create_all`), which does **not** execute `trg_audit_log_immutable` (PL/pgSQL trigger in `20261229_0001_initial_phase1_schema.py`), does not enforce `with_for_update()`, and has looser type/JSON semantics than PostgreSQL 16.
   - `SchemeAssignment` defines `sqlite_where=text("status = 'OPEN'")` alongside `postgresql_where=text("status = 'OPEN'")` in `models.py`, which helps parity for the partial unique index, but Alembic migrations themselves are only tested against Postgres when Postgres is running.
5. **Alembic & Dependency Risks (`backend/requirements.txt`, `backend/pyproject.toml`)** `[Verified from repo]`:
   - `backend/requirements.txt` and `backend/pyproject.toml` use open-ended `>=` lower bounds without upper pins or a lockfile (e.g., `fastapi>=0.115.0`, `sqlalchemy>=2.0.30`, `PyJWT>=2.9.0`), risking breaking upgrades on fresh installs.
   - `psycopg[binary]>=3.2.0` can be blocked by Windows Smart App Control (`DLL load failed while importing pq`, documented in `HANDOFF_MEMBER_3.md`), requiring `pg8000` fallback (`postgresql+pg8000://`).
   - Only one Alembic revision (`20261229_0001`) exists; future schema changes must ensure `alembic check` / head verification in CI.
6. **Timezone / `tzdata` Dependency (`backend/app/core/time_utils.py`)** `[Verified from repo]`:
   - `ZoneInfo("Asia/Riyadh")` relies on the `tzdata` package on Windows (where OS zoneinfo database is absent). `tzdata>=2024.1` is declared in `requirements.txt` and `pyproject.toml`, so removing it or running outside `.venv` on Windows would raise `ZoneInfoNotFoundError`.

---

## 5. Unit & Integration Test Assessment

- **Observed Test Run (`backend\.venv\Scripts\python.exe -m pytest -v --tb=short`)** `[Verified from repo]`:
  - **Result:** `27 passed, 2 skipped, 1 warning in 44.97s` (Python 3.11.9, pytest 9.2.0).
  - **Test Files:**
    - `backend/tests/test_api.py` (10 tests): Covers `/health`, `/auth/login`, `/auth/me`, 401/403/422 paths, RBAC, `/imports/*`, IMP-09 `409` + unlock, IMP-10/CON-11/IMP-12, 403 contractor isolation, AC-19 server clock, CON-07/08/05, CLS-01..06, FR-4 worked/parallel examples, `/dashboard/*`, and `/admin/*`.
    - `backend/tests/test_importer.py` (7 tests): Normalization (`"040"` vs `"40"`), dry-run immutability, duplicates/unknown types, reassignment, closed/cancelled warnings, commit lock.
    - `backend/tests/test_stages.py` (5 tests): 403 isolation, AC-19 server clock, parallel gating & `end_and_next`, CON-07/08 insert/remove, auto-close/early-close/correction requests.
    - `backend/tests/test_metrics.py` (3 tests): Section 7 worked example, parallel interval-union, `Asia/Riyadh` formatting.
    - `backend/tests/test_audit.py` (2 tests): `record_audit_event` persistence and static string check of `20261229_0001_initial_phase1_schema.py` for `trg_audit_log_immutable`.
    - `backend/tests/test_postgres_integration.py` (2 tests, **SKIPPED**): `test_postgres_audit_log_trigger_blocks_update_and_delete` and `test_postgres_partial_unique_index_and_scheme_composite_key`.
- **Fixtures, Isolation, and Mocks** `[Verified from repo]`:
  - `db_session` (`backend/tests/conftest.py`) creates a fresh `sqlite:///:memory:` engine with `PRAGMA foreign_keys=ON` and `seed_all(db)` per test, ensuring strong test isolation.
  - `api_client` overrides `get_db` and monkeypatches `JWT_SECRET_KEY` and `APP_ENV=test`, clearing `get_settings.cache_clear()`.
  - No brittle HTTP/ORM mocks are used in API tests (they exercise real FastAPI routing + SQLAlchemy + seeded data), though `test_audit.py::test_migration_defines_postgres_audit_immutability_trigger` only checks migration file text when Postgres tests are skipped.
- **Why `tests/test_postgres_integration.py` Skipped** `[Verified from repo]`:
  - `_get_pg_url()` checks `os.getenv("TEST_POSTGRES_URL") or os.getenv("DATABASE_URL")` and skips via `pytest.skip("Set DATABASE_URL or TEST_POSTGRES_URL to a PostgreSQL URL to run")` if neither is set to a `postgresql*` URL. Neither env var was set in the current shell session.
- **Highest-Value Missing Tests** `[Inferred from code]`:
  1. **Live Alembic Upgrade + Seed + API Round-Trip on PostgreSQL 16:** Current `test_postgres_integration.py` only tests raw SQL on `audit_log`, `scheme`, and `scheme_assignment`; it does not run `alembic upgrade head` or full API endpoints against Postgres.
  2. **Stage Bulk-Action Partial Failure & Rollback (`POST /stages/bulk-action`):** Verify mixed valid/403/409/404 items in a single bulk request.
  3. **Production Secret Guard (`_get_jwt_secret`):** Test that `APP_ENV=production` with `CHANGE_ME_BEFORE_PRODUCTION` or empty `JWT_SECRET_KEY` raises `RuntimeError`.
  4. **Inactive User / Expired JWT Handling (`get_current_user`):** Verify `401` when `user.is_active=False` after token issuance or when `exp` is in the past.
  5. **Excel Malformed / Oversized / Header-Mismatch Uploads (`_read_upload`, `parse_xlsx_rows`):** Non-xlsx bytes with `.xlsx` extension, missing required columns, or empty sheets.

---

## 6. Encountered Errors & Resolutions

1. **Python 3.11 vs. 3.13+ Venv Selection (`py -3.11` matching `cpython-311`)** `[Verified from repo]`:
   - *Issue:* Running `py -3.11 -m pytest` hit `No module named pytest` because `pytest` is installed in the project virtualenv `backend/.venv` (Python 3.11.9 per `backend/.venv/pyvenv.cfg`), not the global Python 3.11 installation, and the host also has Python 3.13/3.14 installed. Additionally, `HANDOFF_MEMBER_3.md` notes recreating `.venv` if needed.
   - *Resolution:* Invoke `backend\.venv\Scripts\python.exe -m pytest -v` directly to match the `cpython-311` venv with all dependencies installed.
2. **PowerShell `git grep` Pathspec `]` Parsing** `[Verified from repo]`:
   - *Issue:* In Windows PowerShell, unquoted or bracketed pathspecs/patterns passed to `git grep` (e.g., paths or patterns containing `[` / `]`) can be interpreted by git pathspec globbing or PowerShell argument parsing.
   - *Resolution:* Switch to `git ls-files -z` + `git show` (or PowerShell `Select-String` on `git ls-files` output) to safely enumerate and inspect tracked files.
3. **Tracked `__pycache__` Cleanup in `HEAD`** `[Verified from repo]`:
   - *Issue:* Commit `7c12657` accidentally tracked 5,849 `backend/.venv/` files and `__pycache__/*.pyc` bytecode files in git.
   - *Resolution:* Commit `bc52d90` added `backend/.gitignore` (ignoring `.venv/`, `__pycache__/`, `*.py[cod]`, `.pytest_cache/`) and removed the tracked `.venv/` and `__pycache__/*.pyc` files from the git index (`git ls-files | Select-String "__pycache__|\.pyc"` now returns empty).
4. **FastAPI/Starlette `TestClient` `StarletteDeprecationWarning`** `[Verified from repo]`:
   - *Issue:* Running `pytest` emits `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` from `backend/.venv/Lib/site-packages/fastapi/testclient.py:1` because `backend/requirements.txt` and `backend/pyproject.toml` specify `httpx>=0.27.0`.
   - *Resolution:* Non-blocking warning in tests; to resolve cleanly when ready, evaluate upgrading Starlette/FastAPI test dependencies (`httpx2` when supported by the pinned FastAPI/Starlette version) or filter the warning in `pyproject.toml`.
5. **Skipped `tests/test_postgres_integration.py` When Postgres Env Vars Aren't Set** `[Verified from repo]`:
   - *Issue:* `test_postgres_audit_log_trigger_blocks_update_and_delete` and `test_postgres_partial_unique_index_and_scheme_composite_key` in `backend/tests/test_postgres_integration.py` are skipped (`2 skipped`) when neither `TEST_POSTGRES_URL` nor `DATABASE_URL` points to a `postgresql*` URL.
   - *Resolution:* Start PostgreSQL 16 via `docker compose up -d`, run `alembic upgrade head`, set `$env:TEST_POSTGRES_URL = "postgresql+pg8000://uds_user:uds_dev_password@localhost:5432/uds_phase1"`, and run `.\.venv\Scripts\python.exe -m pytest -v -m postgres`.

---

## Addendum: Seed Template Tracking (`is_temporary_template=True`)

- **Location:** `backend/app/seeds/seed_data.py` (`SCHEME_TYPE_CODES`, `DEFAULT_TEMPLATE_SEQUENCES`, `GENERIC_900_SEQUENCE`, `seed_scheme_types()`).
- **Current Behavior:** All 15 seeded `SchemeType` rows (`801`, `802`, `440`, `901`–`912`) are created with `is_temporary_template=True` and placeholder stage sequences from `S01`–`S31` (`seed_scheme_types`). Existing schema/seed compatibility is intentionally preserved.
- **Pre-Submission / Go-Live Replacement Checklist:**
  1. Confirm business-approved stage sequences, `parallel_group` values, `standard_days`, and `is_mandatory` flags per `scheme_type` (`801`, `802`, `440`, `901`–`912`) with operations.
  2. Update templates via `PUT /admin/scheme-types/{scheme_type_id}/template-stages` (or update `seed_data.py` and flip `is_temporary_template=False` once approved).
  3. Confirm real UDS Excel export column headers and status strings, then publish an operations-approved `ImportMappingProfile` version via `POST /admin/import-profiles/{profile_id}/versions`.
