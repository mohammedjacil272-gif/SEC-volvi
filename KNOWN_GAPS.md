# Known Gaps & Deferred Items (Member 1 -> Member 2/3)

## Deferred to Member 2 (API & Auth Layer)
1. **FastAPI REST Endpoints**: Only `GET /health` is implemented in `backend/app/main.py`. Endpoints for auth (`/auth/login`, `/auth/me`), imports (`/imports/preview`, `/imports/commit`), schemes (`/schemes`, `/schemes/{id}/metrics`), stage transitions (`/stages/{id}/start`, `/stages/{id}/end`, `/stages/{id}/end-and-next`), correction requests, and audit log queries need to be wired to the core modules.
2. **JWT / Session Authentication Middleware**: `app/core/security.py` provides Argon2id password hashing and `assert_contractor_scope()` (403 isolation), but JWT token issuance/verification and FastAPI `get_current_user` dependency are deferred to Member 2.
3. **Live PostgreSQL Integration Tests**: Unit tests in `backend/tests/` run against an in-memory SQLite database because the local Docker daemon was not running during Member 1's session. Running `alembic upgrade head` and verifying the PostgreSQL `trg_audit_log_immutable` trigger and `ix_one_open_assignment_per_scheme` partial unique index against live PostgreSQL 16 in Docker is required in Member 2's environment.

## Deferred to Member 3 (Frontend & Live Dashboard)
4. **React / Vite / TS Frontend**: `frontend/` is reserved and empty.
5. **Live Dashboard & SSE/WebSocket Updates**: Real-time dashboard views, Asia/Riyadh formatted tables, and dry-run diff preview UI.

## Reference Data Placeholders
6. **Temporary `scheme_type` Templates**: `801`, `802`, `440`, and `901`-`912` are seeded with `is_temporary_template=True` and placeholder stage sequences from `S01`-`S31`. Final business-approved stage sequences and `standard_days` per scheme type should be confirmed with operations before production.
7. **Default `import_mapping_profile`**: `"Default UDS Excel Profile"` assumes header row 1 with column names `Scheme No`, `Scheme Type`, `Contractor Code`, `Contractor Name`, `Title`, `Location`, `UDS Status`. Real UDS export files may require an updated mapping profile.
