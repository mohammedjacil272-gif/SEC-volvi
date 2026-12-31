# V2 Stage 1 Handoff — Member 1 (Data Model, Migrations, FR-4 Views & Catalog)

- **Branch:** `feat/v2-stage1-data-model` (branched from `main` @ `0e5924a`, `v1.0`)
- **Database:** PostgreSQL 16 (`uds-phase1-postgres`, `uds_phase1`)
- **Spec Reference:** `Phase1_Functional_Specification.pdf` (v1.1 · 8 December 2026)
- **Domain Reference Catalog:** `09-09-2026رموز اوامر العمل بنظام التوزيع الموحد.xlsx` (treated strictly as domain reference metadata—never as an importable batch payload)

---

## 1. Alembic Migration Revisions

1. `20261229_0001` (`backend/alembic/versions/20261229_0001_initial_phase1_schema.py`)
   - Initial 15-table Phase 1 schema, `uq_scheme_no_type`, `ix_one_open_assignment_per_scheme` partial unique index (`WHERE status = 'OPEN'`), `UTC TIMESTAMPTZ` columns, `scheme_stage` snapshot columns (`standard_days`, `is_mandatory`), and append-only `audit_log` trigger `trg_audit_log_immutable`.
2. `20261231_0002` (`backend/alembic/versions/20261231_0002_v2_stage1_alignment.py`) — **HEAD**
   - **Schema & Constraint Alignment (`backend/app/db/models.py` + migration):**
     - `stage`: repaired missing `is_active` column from `0001` (`BOOLEAN NOT NULL DEFAULT true`), added `name_ar` (`VARCHAR(255)`), and `ck_stage_default_standard_days_pos` (`default_standard_days > 0`).
     - `scheme_type`: added `name_ar`, `standard_days` (`INTEGER NOT NULL DEFAULT 30`), `is_sequence_only` (`BOOLEAN NOT NULL DEFAULT false`), `catalog_source`, `catalog_notes`, and `ck_scheme_type_standard_days_pos` (`standard_days > 0`).
     - `scheme_type_stage`: added `ck_scheme_type_stage_standard_days_pos` (`standard_days > 0`) and `ck_scheme_type_stage_seq_pos` (`sequence_order > 0`).
     - `scheme`: added `ck_scheme_lifecycle_status` (`lifecycle_status IN ('OPEN', 'CLOSED', 'CANCELLED')`), `ck_scheme_no_normalized`, and `ck_scheme_type_normalized` (rejects empty/untrimmed/leading-apostrophe keys while preserving `"040"` vs `"40"`).
     - `scheme_assignment`: added `uq_scheme_assignment_seq` (`UNIQUE (scheme_id, assignment_seq)`), `ck_scheme_assignment_seq_pos` (`assignment_seq > 0`), and `ck_scheme_assignment_status` (`status IN ('OPEN', 'CLOSED')`).
     - `scheme_stage`: added provenance columns `start_source`, `end_source`, `inserted_by_user_id` (FK `users.id`), `inserted_at` (`TIMESTAMPTZ`), plus `ck_scheme_stage_standard_days_pos`, `ck_scheme_stage_status` (`IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED', 'CANCELLED')`), and `ck_scheme_stage_end_after_start` (`ended_at IS NULL OR (started_at IS NOT NULL AND ended_at >= started_at)`).

---

## 2. Single-Source FR-4 Metrics Views (`backend/app/metrics/views.py`)

Created in migration `20261231_0002`:
- **`v_scheme_stage_metrics`**:
  - Computes per-stage `duration_minutes` (minute precision, `date_trunc('minute', now())` evaluated at query time for running stages), `duration_hours`, `duration_formatted` (`D d H h`), `variance_minutes`, `is_overdue`, `overdue_days`, `origin` (`template` / `inserted`), and `is_running`.
- **`v_scheme_metrics`**:
  - Computes per-assignment FR-4 metrics using PostgreSQL window-based islands-and-gaps interval union over `scheme_stage` intervals:
    - `active_minutes` (interval union—parallel overlaps counted once)
    - `effort_minutes` (sum of individual stage durations)
    - `lifecycle_minutes` (`assigned_at` -> `closed_at` or query-time `now()`)
    - `idle_minutes` (`lifecycle_minutes - active_minutes`, enforcing `Lifecycle = Active + Idle`)
    - `variance_minutes`, `is_overdue`, `overdue_days` against `scheme_type.standard_days`
    - `active_formatted`, `idle_formatted`, `lifecycle_formatted`, `effort_formatted` (`D d H h`)

---

## 3. Catalog Normalization & Idempotent Seeding (`backend/app/seeds/`)

- Added `backend/app/seeds/uds_catalog.py` and updated `backend/app/seeds/seed_data.py` (STG-10 idempotent).
- **Arabic UDS Normalization (`normalize_uds_arabic_label`):**
  - Strips zero-width characters (`\u200b`, `\u200c`, `\u200d`, `\ufeff`), trims/collapses whitespace, removes stray leading/trailing dots and unmatched `)` punctuation, and normalizes mixed voltage tokens (`٧M` -> `MV`, `اV` -> `LV`).
- **Explicitly Flagged Workbook Anomalies & Placeholders:**
  - **Shifted `405` header note:** Row 119 in the UDS workbook has `None` in column A immediately preceding block `405` at row 120.
  - **Undeclared action codes:** `101` (`وصول أمر العمل`) and `156` (`اصدار شهادة الانجاز`) appear in sequence blocks but are missing from the top-right master action table; flagged `declared_in_master_table=False` in `uds_reference_catalog_metadata`.
  - **Sequence-only scheme types:** `405`, `442`, `460`, `360`, `341`, `342`, `334` appear in sequence blocks without entries in the top-left master table; seeded with `is_sequence_only=True`, `is_temporary_template=True`, and `catalog_notes`.
  - **Master-only scheme types without sequence blocks:** `803`, `461`, `440`, `432`, `431`, `403`.
  - **Q1 / Q4 pending business sign-off:** All seeded `scheme_type` templates retain `is_temporary_template=True` with dummy `standard_days` and placeholder stage templates (`S01`–`S31`), and `system_setting.uds_reference_catalog_metadata` records pending Q1/Q4 sign-off rather than inventing final operational values.

---

## 4. Verification & Gate Results

### Alembic Clean-DB Gate
```powershell
docker exec uds-phase1-postgres psql -U uds_user -d uds_phase1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
cd backend
$env:DATABASE_URL="postgresql+psycopg://uds_user:uds_dev_password@localhost:5432/uds_phase1"
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\alembic.exe current
.\.venv\Scripts\python.exe -m app.seeds.seed_data
```
Output:
- `Running upgrade  -> 20261229_0001, Initial Phase 1 schema with audit_log immutability trigger.`
- `Running upgrade 20261229_0001 -> 20261231_0002, V2 Stage 1 schema/constraint alignment and FR-4 metric views.`
- `20261231_0002 (head)`
- `Phase 1 seed completed successfully.` (also verified idempotent on repeated execution)

### Live PostgreSQL `pytest` Gate
```powershell
cd backend
$env:TEST_POSTGRES_URL="postgresql+psycopg://uds_user:uds_dev_password@localhost:5432/uds_phase1"
.\.venv\Scripts\python.exe -m pytest -v --tb=short
```
Output:
- **`38 passed, 1 warning in 13.60s`** (`0 failed, 0 skipped`)
- Includes:
  - `tests/test_postgres_integration.py`: `audit_log` trigger immutability, partial unique index `ix_one_open_assignment_per_scheme`, composite-key normalization (`040` vs `40` + check constraints), and `v_scheme_stage_metrics` / `v_scheme_metrics` interval union & overdue verification.
  - `tests/test_seeds.py`: UDS Arabic label normalization, `seed_all` idempotency + anomaly flags, and STG-14 stage snapshot immutability.
