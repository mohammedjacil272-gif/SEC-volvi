# UI/UX Reference — Contractor Facing (`pms.nexusbundle.com`)

> **Inspection Status:** Partial / Blocked on Contractor Authentication  
> **Target URL:** `https://pms.nexusbundle.com/`  
> **Observed Date:** 2026-12-31  
> **Session Recording:** `C:/Users/moham/.gemini/antigravity-cli/brain/066b4ba8-26c0-422a-9cec-0cac548cdb5a/recording.mp4`

> [!WARNING]
> **Contractor Screens Not Yet Observed**  
> The active browser session on `https://pms.nexusbundle.com/home` was authenticated as a **Super Admin / internal employee** (`ahmedghanim` / `احمد عبدالله غانم`, `person_IsSuperAdmin: true`), **not** a contractor account. Per instructions, no admin, import-operator, or internal-management modules were crawled.  
> Once you sign in with a contractor account, re-run the browser inspection to fill in all sections marked `BLOCKED / NOT OBSERVED`.

---

## 1. Observed UI Inventory

### A. Verified Baseline Shell, Framework & Design Tokens (observed on `/home`)

| Category | Observed Value |
| --- | --- |
| **Route Observed** | `https://pms.nexusbundle.com/home` |
| **Direction / Language** | `dir="rtl"`, `lang="ar"` |
| **UI Framework / Theme** | Angular Material + Vex (`vex-layout-ikaros`, `vex-theme-default`, `light`) + DevExtreme (`dx.fluent.saas.light.css`) |
| **Loaded Fonts** | `Cairo` (400, 700), `Amiri` (400, 700), `Roboto` (100–900), `Inter var` (100–900), `Material Icons` |
| **Primary Color** | `--dx-color-primary: #5486ff` |
| **Semantic Colors** | Success: `#19914B` · Danger: `#DC2828` · Warning: `#fde300` |
| **Neutral / Surface Colors** | Main BG: `#FAFBFF` · Border: `#e5e8f0` · Text: `#21293b` |
| **Card Styling** | Background: `#FFFFFF` · Border: `1px solid rgba(203, 213, 225, 0.75)` · Radius: `20px` · Shadow: `0 14px 30px rgba(15, 23, 42, 0.05)` |
| **Header Controls Observed** | Logo, `الخدمات` (Services) dropdown, page title `الرئيسية`, bookmark button, notifications bell with badge (`84`), language switcher (`عربي` / `إنجليزي`), user avatar + display name |

### B. Current Authenticated Session (Non-Contractor — Stopped Immediately)

- **Display Name:** احمد عبدالله غانم (`Ahmed Abdallah Ghanim`)
- **Login Name:** `ahmedghanim`
- **Role / Flags (from `user_login`):**
  - `person_IsSuperAdmin`: `true`
  - `person_KindTID`: `2`
  - `loginUserEmployee_ID`: present (internal employee record)
  - Holds all 9 internal/admin module permits: Assets (`الأصول`), HR (`الموارد البشرية`), Warehouses (`المستودعات`), Settings (`الإعدادات`), Expenses (`إدارة النفقات`), Quality Management (`إدارة الجودة`), Productivity (`إدارة الإنتاجية`), Legal Department (`الإدارة القانونية`), and Health & Safety (`الصحة والسلامة`).
- **Visible `/home` Sections (not crawled):**
  - `العقود` (7 contracts)
  - `ادارة النظام` (7 internal management modules)
  - `المستودعات` (2 warehouse tiles)
  - `الإعدادات` (2 settings tiles)

### C. Contractor-Facing Areas — Observation Status

| # | Area | Status | What Was Observed |
| --- | --- | --- | --- |
| 1 | **Contractor Login & Shell** | `PARTIAL` | Baseline RTL shell, Vex/DevExtreme theme, top header bar, language switcher, notifications badge, and user menu observed on `/home`. Contractor-specific portal switcher, contractor-scoped sidebar items, active-route highlight, `Asia/Riyadh` clock display, and contractor role badge: **BLOCKED / NOT OBSERVED** (Super Admin session active). |
| 2 | **My Schemes List** | `BLOCKED / NOT OBSERVED` | Requires contractor login. Layout, search/filters (type, current stage, status, district), table/card columns, sorting, pagination, row-click target, and empty state not yet inspected. |
| 3 | **Scheme Detail & Stage Execution** | `BLOCKED / NOT OBSERVED` | Requires contractor login. Step grouping, parallel stages side by side, horizontal timeline/progress bars, Start / End & Next / End buttons, disabled/grey states + tooltips, confirmation dialogs, bulk actions, origin borders/badges, mandatory/optional badges, status chips, overdue/timer markers, and correction/pencil indicators not yet inspected. |
| 4 | **Add Stage / Early Close / History / Corrections** | `BLOCKED / NOT OBSERVED` | Requires contractor login. Add-stage picker/drawer, position rules, supervisor-only close-scheme modal/tooltip, read-only assignment History tab, and Correction Requests list/form (status chips + admin note) not yet inspected. |
| 5 | **Scoped Contractor Dashboard** | `BLOCKED / NOT OBSERVED` | Requires contractor login. KPI cards, charts, drill-down clicks, refresh indicator, and Excel export trigger not yet inspected. |

---

## 2. SEC-volvi Contractor Mapping & Guardrails

Baseline design alignment is ready from `/home`; behavioral and visual parity checks for contractor workflows remain pending until a contractor account is signed in.

| Spec ID | Guardrail / Requirement | Observed NexusBundle Reference | Status & Implementation Note |
| --- | --- | --- | --- |
| **CON-01** | Contractor scope isolation | Non-contractor session exposed all 9 internal modules and 7 internal management tiles (`ادارة النظام`, `المستودعات`, `الإعدادات`). | **Pending contractor verification.** Enforce strict API + route-level isolation so contractors only see assigned schemes and contractor navigation. |
| **CON-02** | Parallel step gating | Not yet observed. | **Pending contractor verification.** Render parallel stages side by side and gate downstream steps until required predecessors complete. |
| **CON-03** | Server clock, NO manual date/time inputs | Not yet observed (`Asia/Riyadh` clock not seen in Super Admin header). | **Pending contractor verification.** Display read-only `Asia/Riyadh` server time indicator and omit manual timestamp inputs on stage actions. |
| **CON-04** | Confirmation dialogs | Not yet observed. | **Pending contractor verification.** Wrap Start / End / End & Next and close actions in explicit confirmation modals before mutating state. |
| **CON-05** | Correction requests | Not yet observed. | **Pending contractor verification.** Provide Correction Requests list + form with status chips and read-only admin note field. |
| **CON-07/08** | Stage insert / remove rules | Not yet observed. | **Pending contractor verification.** Implement add-stage picker/drawer respecting position rules and mandatory/optional stage locks. |
| **CON-09** | Bulk actions | Not yet observed. | **Pending contractor verification.** Add guarded multi-select bulk actions only where eligible stages share valid transitions. |
| **CON-11** | Marker legend | Baseline semantic colors observed: primary `#5486ff`, success `#19914B`, danger `#DC2828`, warning `#fde300`. | **Pending contractor verification.** Document and display legend for origin borders/badges, mandatory/optional badges, overdue timers, and correction/pencil markers. |
| **CLS-02/03** | Supervisor early close | Not yet observed. | **Pending contractor verification.** Gate close-scheme action to supervisor role with disabled state/tooltip or permission guard for regular contractors. |
| **403 / 409** | Permission-denied & conflict handling | Not yet observed. | **Pending contractor verification.** Show clear `403` permission-denied UI (no internal module leaks) and `409` stale-state/conflict refresh banners. |

---

## 3. Member 3 Contractor Build Checklist

Align React + Vite + TypeScript + Tailwind styling to the verified baseline tokens (`dir="rtl"`, `Cairo` primary font, `#FAFBFF` page background, `#FFFFFF` cards with `20px` radius and `rgba(203, 213, 225, 0.75)` border, `#5486ff` primary, `#19914B` success, `#DC2828` danger, `#fde300` warning, `#21293b` body text).

### Shell & Global
- [ ] **ContractorShell** (`dir="rtl"`, header with logo, page title, `Asia/Riyadh` server clock indicator, notifications, `عربي`/`إنجليزي` switcher, user/role badge, scoped sidebar only)
  - States: loading, error, `403` permission-denied (redirect/block non-contractor routes)
- [ ] **MarkerLegend** (origin border/badge, mandatory/optional, status chips, overdue timer, correction/pencil)
  - States: default, compact/collapsible

### My Schemes
- [ ] **MySchemesListPage** (search + filters: type, current stage, status, district; sortable table/cards; pagination; row click to detail)
  - States: loading skeleton, empty ("no assigned schemes"), error + retry, `403` denied

### Scheme Detail & Stage Execution
- [ ] **SchemeDetailPage** (header summary, horizontal timeline/progress bar, tabs: Stages / History / Corrections)
  - States: loading skeleton, empty, error + retry, `403` denied, `409` conflict/stale-refresh banner
- [ ] **StageExecutionBoard** (step grouping, side-by-side parallel stages, Start / End & Next / End buttons, disabled + tooltip gating, no manual date/time inputs)
  - States: loading, disabled/gated, in-progress, overdue, completed, `409` conflict
- [ ] **BulkStageActionBar** (multi-select eligible stages with confirmation dialog)
  - States: hidden when empty selection, disabled on incompatible selection, submitting, error/`409`
- [ ] **StageConfirmModal** (Start / End / End & Next confirmation displaying server timestamp note)
  - States: idle, submitting, error/`409`

### Add Stage / Early Close / History / Corrections
- [ ] **AddStageDrawer** (picker respecting position rules + remove guard for optional stages only)
  - States: loading options, empty, submitting, validation error, `403`/`409`
- [ ] **EarlyCloseModal** (supervisor-only trigger; disabled + tooltip for non-supervisor contractors)
  - States: gated/disabled, idle, submitting, `403` denied, `409` conflict
- [ ] **AssignmentHistoryTab** (read-only timeline/table of assignment changes)
  - States: loading, empty, error
- [ ] **CorrectionRequestsPanel** (list with status chips + admin note; submit form without manual clock override)
  - States: loading, empty, submitting, error, `403`/`409`

### Scoped Contractor Dashboard
- [ ] **ContractorDashboardPage** (KPI cards, charts, drill-down links to filtered My Schemes, refresh indicator, Excel export trigger)
  - States: loading skeleton, empty, error + retry, exporting, `403` denied
