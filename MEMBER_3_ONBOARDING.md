# Member 3 Onboarding & Execution Guide (Frontend UI/UX with Antigravity + Stitch)

## 1. Project Context
- **Repository:** `https://github.com/mohammedjacil272-gif/SEC-volvi.git` (local path: `C:\Users\moham\Desktop\SEC-project`)
- **Branch:** `main` (latest verified commit: `dcef584`)
- **Goal:** Build the Phase 1 web frontend in `frontend/` using **Vite + React** (running on `http://localhost:5173`, already allowlisted by backend CORS) and connect it to the completed FastAPI backend (`http://127.0.0.1:8000`).
- **Timezones:** Backend stores timestamps in `UTC` and formats display fields in `Asia/Riyadh` (e.g., `expires_at_riyadh`).
- **Roles & Access Control (RBAC):**
  - `ADMIN`, `IMPORT_OPERATOR`, `CLIENT_SUPERVISOR`, `CONTRACTOR_USER`, `CONTRACTOR_SUPERVISOR`, `VIEWER`
  - Cross-contractor isolation (`403`) is enforced server-side on schemes, stages, metrics, corrections, and dashboard analytics.
- **Key Reference Docs in Repo:**
  - `HANDOFF_MEMBER_3.md` — full REST API contract & setup commands
  - `AUDIT_REPORT.md` — repo audit, known risks, and `is_temporary_template=True` seed tracking checklist

---

## 2. Where We Are Currently
- **Member 1 (Database & Core Logic):** Complete. Alembic migration `20261229_0001 (head)` is applied on PostgreSQL 16 (`uds_phase1`), including the `audit_log` immutability trigger (`trg_audit_log_immutable`) and composite/partial unique indexes. Idempotent seeds exist in `backend/app/seeds/seed_data.py`.
- **Member 2 (FastAPI Backend, RBAC & Hardening):** Complete and pushed to `origin/main` (`dcef584`):
  - **Hardening applied:**
    - 10 MiB max upload guard (`413 Payload Too Large`) on import endpoints (`MAX_UPLOAD_BYTES`)
    - Login rate limiting (`429 Too Many Requests`) on `POST /auth/login`
    - Dialect-aware `FOR UPDATE NOWAIT` commit lock handling (`409 Conflict`) on PostgreSQL
    - SQL-level contractor scoping, search, filtering, and pagination in `/schemes` and `/metrics`
    - Pinned Windows Python 3.11 lockfile at `backend/requirements.lock`
  - **Verification status:** `33 passed, 0 skipped, 1 warning` (upstream `StarletteDeprecationWarning` from `fastapi/testclient.py`). Both live PostgreSQL 16 integration tests pass.
  - **Live API:** Boots cleanly via Uvicorn at `http://127.0.0.1:8000` (`/health`, `/docs`).
- **Member 3 (Frontend UI/UX):** Ready to start. `frontend/` currently contains only an empty `frontend/src` directory.

---

## 3. Using Antigravity + Stitch for UI/UX
Member 3 should use **Stitch** to design/generate the UI screens and UX flows first, then use **Antigravity** to scaffold the React components, wire up API calls, and enforce RBAC/error handling.

### Recommended Workflow
1. **Design in Stitch (UX & Visual Layout):**
   - Generate consistent, clean dashboard layouts covering the core views:
     1. **Login Screen** (`/login`) — username/password form, inline `401` and `429` rate-limit feedback.
     2. **Dashboard / Overview** (`/`) — KPI cards, FR-4 `Lifecycle = Active + Idle` breakdowns, `Asia/Riyadh` timestamps.
     3. **Schemes List & Detail** (`/schemes`, `/schemes/:id`) — search, contractor filter, pagination, CON-11 reassignment markers (`is_reassigned`, `reassignment_marker`), read-only prior assignments, stage timeline, audit trail, and correction requests.
     4. **Stage Actions** (inline/drawer on Scheme Detail) — `START`, `END`, `END_AND_NEXT`, bulk action modal, CON-07 insert stage, and CLS-02..06 supervisor early-close/cancel modal with mandatory reason.
     5. **Excel Imports (FR-1)** (`/imports`) — `.xlsx` drag-and-drop upload (`10 MiB` client hint matching backend `413`), IMP-09 lock banner + `ADMIN` unlock button, dry-run preview table (diffs/warnings/errors), commit button (`409` handling), batch history, and `.xlsx` report download.
2. **Implement in Antigravity:**
   - Feed Stitch exports/screenshots + `HANDOFF_MEMBER_3.md` into Antigravity.
   - Instruct Antigravity to keep API calls centralized in a typed client (e.g., `frontend/src/api/client.ts`) using `VITE_API_BASE_URL=http://127.0.0.1:8000`.
   - Never hardcode secrets, JWT tokens, or client-side timestamps (`client_timestamp` is ignored by the server per AC-19).

---

## 4. Guidelines
- **Match the API Contract Exactly:** Use the routes and response fields in `HANDOFF_MEMBER_3.md` and `http://127.0.0.1:8000/openapi.json` rather than inventing mock fields.
- **Role-Aware UI (Defense in Depth):** Hide/disable unauthorized controls by role (`ADMIN`, `IMPORT_OPERATOR`, `CLIENT_SUPERVISOR`, contractor roles, `VIEWER`), and still handle `401` (redirect to `/login`) and `403` (permission notice) gracefully.
- **Handle Hardened Error Codes:**
  - `401`: Invalid/expired JWT → clear token and redirect to `/login`.
  - `403`: Cross-contractor or role restriction → clear inline error banner.
  - `409`: IMP-09 import lock held by another operator → show lock owner/status and `ADMIN` unlock option.
  - `413`: Upload exceeds 10 MiB → show file-size validation message before/after submit.
  - `429`: Login rate limit hit → show cooldown message from response.
- **Display Timezones Consistently:** Display `Asia/Riyadh` formatted fields returned by the backend where available; do not send client-side timestamps for stage mutations.
- **Repo Hygiene:** Do not commit `node_modules/`, `.env`, `.venv/`, or `__pycache__/`. Keep frontend work on a feature branch (e.g., `feat/member-3-frontend`) or commit cleanly to `main`.

---

## 5. Deliverables
1. **Stitch UI/UX Screens/Exports** covering Login, Dashboard, Schemes List/Detail, Stage Actions, and Excel Imports (Preview/Commit/History).
2. **Scaffolded Frontend App** in `frontend/` (Vite + React, runnable via `npm run dev` on `http://localhost:5173`).
3. **Centralized API Client & Auth Context** handling JWT login, `/auth/me` session hydration, Authorization Bearer header injection, and `401`/`403`/`409`/`413`/`429` error handling.
4. **End-to-End Wired Views:**
   - Auth (`/auth/login`, `/auth/me`)
   - Schemes & Metrics (`/schemes`, `/schemes/{id}`, `/schemes/{id}/metrics`)
   - Stage Mutations (`/stages/{id}/start`, `/end`, `/end-and-next`, `/stages/bulk-action`, `/schemes/{id}/stages`, `/schemes/{id}/early-close`)
   - Imports (`/imports/lock`, `/unlock`, `/preview`, `/commit`, `/batches`, `/batches/{id}`, `/report.xlsx`)
5. **Verification & Handoff Note:** Screenshot/build check (`npm run build` passes with zero errors) plus a short `FRONTEND_NOTES.md` documenting routes, env vars, and any remaining backend/seed TODOs (including `is_temporary_template=True` in `backend/app/seeds/seed_data.py`).

---

## 6. Prerequisites, Dependencies & Setup Commands

### Prerequisites to Install
- **Node.js (LTS 20+)** and **npm** (verify with `node -v` and `npm -v`)
- **Docker Desktop** (with WSL2 enabled on Windows)
- **Python 3.11** (`py -3.11`) matching `backend/.venv`
- **Git**

### Step 1: Pull Latest Repo
```powershell
git clone [https://github.com/mohammedjacil272-gif/SEC-volvi.git](https://github.com/mohammedjacil272-gif/SEC-volvi.git) SEC-project
# Or, if already cloned:
cd SEC-project
git pull origin main