# Handoff Guide: Member 2 -> Member 3

## 1. Exact Setup & Run Commands

### Start PostgreSQL 16 (Docker)
```powershell
Copy-Item .env.example .env
docker compose up -d
docker compose ps   # wait until uds-phase1-postgres is healthy
```

### Recreate Python Environment, Editable Install, Migrate & Seed
```powershell
cd backend
Remove-Item -Recurse -Force .venv -ErrorAction SilentlyContinue
py -m venv .venv   # or: & "$env:LOCALAPPDATA\Python\pythoncore-3.15-64\python.exe" -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip setuptools wheel
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"

# Note: If Windows Application Control blocks psycopg_binary DLLs, use pure-Python pg8000:
$env:DATABASE_URL = "postgresql+pg8000://uds_user:uds_dev_password@localhost:5432/uds_phase1"

.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m app.seeds.seed_data   # safe to re-run (idempotent)
```

### Verify Live PostgreSQL 16 Triggers, Indexes & Seed Counts
```powershell
docker exec uds-phase1-postgres psql -U uds_user -d uds_phase1 -c "\dt" -c "SELECT indexname, indexdef FROM pg_indexes WHERE tablename IN ('scheme', 'scheme_assignment') AND indexname IN ('uq_scheme_no_type', 'ix_one_open_assignment_per_scheme');" -c "SELECT tgname, pg_get_triggerdef(oid) FROM pg_trigger WHERE tgname = 'trg_audit_log_immutable';"
```

### Run Pytest (Unit/API + Live PostgreSQL Integration)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v -m "not postgres"

$env:TEST_POSTGRES_URL = "postgresql+pg8000://uds_user:uds_dev_password@localhost:5432/uds_phase1"
.\.venv\Scripts\python.exe -m pytest -v -m postgres
```

### Boot FastAPI (Localhost Only)
```powershell
cd backend
$env:DATABASE_URL = "postgresql+pg8000://uds_user:uds_dev_password@localhost:5432/uds_phase1"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
# Interactive OpenAPI docs: http://127.0.0.1:8000/docs
```

---

## 2. Implemented REST API Surface (Member 2)

CORS is pre-enabled in non-production environments for `http://localhost:5173` and `http://127.0.0.1:5173` (Vite frontend).

### Health & Auth / RBAC (`app/api/auth.py`, `app/api/deps.py`, `app/core/security.py`)
- `GET /health` — liveness + timezone config (`UTC` storage, `Asia/Riyadh` display)
- `POST /auth/login` — verifies Argon2id password hash, returns signed JWT (`JWT_SECRET_KEY`), `expires_at`, `expires_at_riyadh`, and user profile
- `GET /auth/me` — returns authenticated user profile (`401` if missing/invalid/expired JWT)
- Roles enforced: `ADMIN`, `IMPORT_OPERATOR`, `CLIENT_SUPERVISOR`, `CONTRACTOR_USER`, `CONTRACTOR_SUPERVISOR`, `VIEWER`
- Cross-contractor isolation (`403`) enforced across scheme list/detail/metrics, stage mutations, correction requests, and dashboard analytics

### FR-1 Excel Imports (`app/api/imports.py`)
- `GET /imports/lock` — current IMP-09 single-operator commit lock status (`ADMIN`, `IMPORT_OPERATOR`)
- `POST /imports/unlock` — `ADMIN`-only stale lock release (audited as `IMPORT_LOCK_RELEASED`)
- `POST /imports/preview` — dry-run `.xlsx` preview (no scheme mutation, SHA-256 duplicate hash check, row-level diffs/errors/warnings)
- `POST /imports/commit` — commit `.xlsx` import protected by IMP-09 lock (`409` if held by another operator)
- `GET /imports/batches` — paginated batch history
- `GET /imports/batches/{batch_id}` — batch detail with per-row results
- `GET /imports/batches/{batch_id}/report.xlsx` — downloadable multi-sheet `.xlsx` result report (`Summary`, `Row Results`)

### FR-2/3/6 Schemes, Stages & Corrections (`app/api/schemes.py`, `app/api/stages.py`, `app/api/corrections.py`)
- `GET /schemes` — filtered, paginated scheme list with CON-11 reassignment markers (`is_reassigned`, `assignment_count`, `reassignment_count`, `reassignment_marker`), current stage codes, and FR-4 formatted metrics
- `GET /schemes/{scheme_id}` — full detail with CON-11 markers, `prior_assignments_read_only`, `assignment_history`, `audit_timeline`, and `correction_requests`
- `GET /schemes/{scheme_id}/metrics` — FR-4 interval-union metrics (`Lifecycle = Active + Idle`), per-stage breakdown, and idle gaps in `Asia/Riyadh`
- `POST /schemes/{scheme_id}/stages` — CON-07 insert stage into open assignment
- `POST /schemes/{scheme_id}/early-close` — CLS-02..06 supervisor-only (`ADMIN` / `CLIENT_SUPERVISOR`) early close or cancel with mandatory reason
- `POST /stages/{scheme_stage_id}/start` — server-clock-only (`client_timestamp` ignored per AC-19)
- `POST /stages/{scheme_stage_id}/end` — server-clock-only, reports `scheme_auto_closed` (CLS-01)
- `POST /stages/{scheme_stage_id}/end-and-next` — completes stage and auto-starts next eligible stage(s), including parallel groups
- `POST /stages/bulk-action` — bulk `START`, `END`, or `END_AND_NEXT` with per-item outcomes
- `POST /stages/{scheme_stage_id}/remove` — CON-08 remove `NOT_STARTED` optional stage (or mandatory with supervisor override)
- `GET /correction-requests` — list correction requests (contractor-scoped)
- `POST /correction-requests` — CON-05 submit timestamp/state correction request
- `POST /correction-requests/{request_id}/resolve` — `ADMIN` / `CLIENT_SUPERVISOR` approve/reject

### FR-4/5 Dashboard & Metrics (`app/api/metrics.py`)
All analytics endpoints support contractor-scope filtering and `Asia/Riyadh` formatting:
- `GET /dashboard/kpis`
- `GET /dashboard/schemes-by-stage`
- `GET /dashboard/avg-stage-duration`
- `GET /dashboard/idle-gaps`
- `GET /dashboard/idle-exceptions?threshold_hours=48`
- `GET /dashboard/contractor-comparison`
- `GET /dashboard/daily-intake`
- `GET /dashboard/aging-bands`
- `GET /dashboard/export.xlsx` — multi-sheet `.xlsx` export of all analytics tabs

### Admin Configuration & Audit (`app/api/admin.py`)
- `GET /admin/import-profiles`, `POST /admin/import-profiles`, `POST /admin/import-profiles/{profile_id}/versions` (versioned profiles without schema redesign; historical batch FKs stay intact)
- `GET /admin/stages`, `POST /admin/stages`, `PATCH /admin/stages/{stage_id}`
- `GET /admin/scheme-types`, `POST /admin/scheme-types`, `PUT /admin/scheme-types/{scheme_type_id}/template-stages`
- `GET /admin/settings`, `PUT /admin/settings/{key}` (audited override with mandatory `reason`)
- `GET /admin/audit-log` (`ADMIN` / `CLIENT_SUPERVISOR`, read-only filtered query)

---

## 3. Seeded Accounts (Password: `SEED_DEFAULT_PASSWORD` in `.env`, default `ChangeMe!Phase1Dev`)

| Username | Role | Contractor Scope |
| :--- | :--- | :--- |
| `admin` | `ADMIN` | Global |
| `import_op` | `IMPORT_OPERATOR` | Global |
| `client_sup` | `CLIENT_SUPERVISOR` | Global |
| `contractor_a_user` | `CONTRACTOR_USER` | `C-ALPHA` |
| `contractor_a_sup` | `CONTRACTOR_SUPERVISOR` | `C-ALPHA` |
| `contractor_b_user` | `CONTRACTOR_USER` | `C-BETA` |
| `viewer` | `VIEWER` | Global (read-only) |

---

## 4. Packaging, Environment & Verification Summary

- Added `backend/.gitignore` (`.venv/`, `__pycache__/`, `*.py[cod]`, `.pytest_cache/`, etc.) and untracked all 5,849 broken `backend/.venv/` files and tracked `__pycache__/*.pyc` files from git index.
- Fixed `backend/pyproject.toml` with `[build-system]` and `[tool.setuptools.packages.find]` (`include = ["app*", "alembic*"]`) so `pip install -e ".[dev]"` succeeds cleanly on Python 3.15.3.
- Updated `backend/app/core/config.py` to load repo-root `.env` and derive `database_url` from `POSTGRES_*` variables; cached SQLAlchemy engine/sessionmaker in `backend/app/db/session.py`.
- Verified live PostgreSQL 16 (`uds-phase1-postgres`): `alembic upgrade head`, idempotent `seed_data`, 15 tables, `uq_scheme_no_type`, `ix_one_open_assignment_per_scheme`, and `trg_audit_log_immutable` trigger blocking `UPDATE` and `DELETE`.

---

## 5. Open Risks & Deferred Items for Member 3

1. **Windows Application Control & `psycopg_binary`**: On Windows machines with Smart App Control / Application Control policies, `psycopg_binary`'s unsigned `.pyd` DLL may be blocked (`DLL load failed while importing pq`). Pure-Python `pg8000>=1.31.2` is included in dependencies and verified against live PostgreSQL 16 via `DATABASE_URL=postgresql+pg8000://...`.
2. **Frontend & Live Dashboard (`frontend/`)**: Build the React / Vite / TypeScript UI wired to the endpoints above, including JWT login, role-gated navigation, dry-run Excel diff preview UI, stage tracker with CON-11 reassignment badges, correction request modal, and `Asia/Riyadh` dashboards.
3. **Production Secret Rotation**: `.env.example` ships `JWT_SECRET_KEY=CHANGE_ME_BEFORE_PRODUCTION`. Production mode (`APP_ENV=production`) explicitly refuses to sign/verify JWTs with the placeholder secret.
4. **Placeholder Reference Data**: Temporary `scheme_type` templates (`801`, `802`, `440`, `901`-`912`) and `"Default UDS Excel Profile"` should be replaced with operations-approved mappings before go-live (via `/admin/import-profiles/{id}/versions` and `/admin/scheme-types/{id}/template-stages`).
5. **Realtime Updates (Optional)**: Member 3 may add polling or SSE/WebSocket push for live dashboard refreshes on stage mutations and import commits.
