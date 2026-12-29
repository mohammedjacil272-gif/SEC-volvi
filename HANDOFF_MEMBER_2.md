# Handoff Guide: Member 1 -> Member 2

## 1. Exact Setup & Run Commands

### Start PostgreSQL 16 (Docker)
```powershell
Copy-Item .env.example .env
docker compose up -d
docker compose ps   # wait until uds-phase1-postgres is healthy
```

### Python Environment, Migrations & Seeds
```powershell
cd backend
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m app.seeds.seed_data   # safe to re-run (idempotent)
```

### Run Unit Tests
```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

### Boot FastAPI (Localhost Only)
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --reload
```

---

## 2. Seeded Accounts & Contractors

All seeded accounts use the password from `SEED_DEFAULT_PASSWORD` in `.env` (default in `.env.example`: `ChangeMe!Phase1Dev`), hashed with Argon2id.

| Username | Role | Contractor Scope | Email |
| :--- | :--- | :--- | :--- |
| `admin` | `ADMIN` | Global | `admin@uds.local` |
| `import_op` | `IMPORT_OPERATOR` | Global | `import.operator@uds.local` |
| `client_sup` | `CLIENT_SUPERVISOR` | Global | `client.supervisor@uds.local` |
| `contractor_a_user` | `CONTRACTOR_USER` | `C-ALPHA` | `contractor.a.user@uds.local` |
| `contractor_a_sup` | `CONTRACTOR_SUPERVISOR` | `C-ALPHA` | `contractor.a.supervisor@uds.local` |
| `contractor_b_user` | `CONTRACTOR_USER` | `C-BETA` | `contractor.b.user@uds.local` |
| `viewer` | `VIEWER` | Global (read-only) | `viewer@uds.local` |

Seeded reference data:
- **Stages**: `S01` through `S31`
- **Scheme Types (temporary templates)**: `801`, `802`, `440`, `901`-`912`
- **Import Mapping Profile**: `"Default UDS Excel Profile"`
- **Sample Excel Fixtures** (`fixtures/xlsx/`): `valid.xlsx`, `dupes.xlsx`, `reassign.xlsx`, `closed_cancelled.xlsx`

---

## 3. Implemented Invariants & Core Modules

- **Database Schema (`backend/alembic/versions/20261229_0001_initial_phase1_schema.py`, `backend/app/db/models.py`)**:
  - UUID surrogate PKs on all entities.
  - Unique composite key `(scheme_no, scheme_type)` (`uq_scheme_no_type`) on `scheme`.
  - Partial unique index `ix_one_open_assignment_per_scheme` on `scheme_assignment(scheme_id)` where `status = 'OPEN'`.
  - `standard_days` and `is_mandatory` snapshotted onto `scheme_stage` at creation/insertion.
  - All timestamps stored as UTC `TIMESTAMPTZ` (minute precision via `utc_now_minute()`), formatted in `Asia/Riyadh` via `format_riyadh()`.
  - PostgreSQL trigger `trg_audit_log_immutable` blocking `UPDATE` and `DELETE` on `audit_log`.
- **Importer (`backend/app/importer/`)**:
  - SHA-256 file hash check, text-preserving key normalization (trims whitespace, strips leading `'`, preserves `"040"` != `"40"`).
  - In-file duplicate rejection (`"duplicate key in file"`), unknown type rejection (`"unknown scheme type"`).
  - Dry-run preview vs. commit with IMP-09 commit lock (`system_setting` key `import_commit_lock`).
  - IMP-10 reassignment closes prior assignment as `is_read_only=True` and opens a new assignment with restarted stages.
  - IMP-12 / CLS-05 warnings: `"contractor changed on closed scheme"`, `"Cancelled / closed in UDS"`.
- **Stages (`backend/app/stages/state_machine.py`)**:
  - Server-clock-only (`Start`, `End & Next`, `End`); client timestamps are ignored.
  - Cross-contractor isolation via `assert_contractor_scope()` (raises `PermissionError` -> map to HTTP `403`).
  - Parallel step gating by `sequence_order` / `parallel_group`.
  - CON-07/08 `insert_stage` / `remove_stage`, FR-6 auto-close (`CLS-01`) & `early_close_scheme` (`CLS-02..06`), and CON-05 `correction_request` workflow.
- **Metrics (`backend/app/metrics/calculator.py`)**:
  - FR-4 24-hour calendar-time calculator merging overlapping intervals so parallel stages are not double-counted (`Lifecycle = Active + Idle`).

---

## 4. Open Risks

1. **Docker/PostgreSQL Migration Verification**: `alembic upgrade head` has not yet been executed against a live PostgreSQL 16 container in this repo because Docker Desktop was not running. Run `docker compose up -d` and `alembic upgrade head` first thing.
2. **IMP-09 Lock Stale Recovery**: If an import worker crashes mid-commit outside a transaction, `system_setting.import_commit_lock` could remain `locked=true` unless released by an Admin endpoint or timeout check. Consider adding a TTL or Admin unlock endpoint in Member 2.
3. **Python Version Note**: Local test execution used Python 3.11.9 in `backend/.venv` (compatible with Python 3.12+); `backend/pyproject.toml` allows `>=3.11`.
