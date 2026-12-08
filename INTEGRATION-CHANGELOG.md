# Integration Changelog — HireMate Hybrid Admin Portal

This release merges the standalone Super Admin Portal into the original HireMate project as one
application (Next.js frontend + Express backend + MongoDB). Worker, Employer and JARVIS behaviour is
unchanged except for additive telemetry.

See `docs/INTEGRATION-ANALYSIS.md` for the design and data-mapping rationale, and `SETUP.md` for
run/build/deploy instructions.

## Added — backend

### Portal API

- `src/routes/adminPortalRoutes.js` — `/api/admin/portal` route table with per-route permissions and
  CSRF on writes.
- `src/controllers/adminPortalController.js` — handlers returning `{ success, data, pagination }`.
- `src/utils/adminPortalUtils.js` — pagination, date ranges, CSV, status mapping, work-status
  derivation, legacy-safe filters.
- `src/utils/adminPortalGuards.js` — pure moderation and sensitive-settings guards.
- `src/services/adminPortalShapers.js` — worker/employer/job/application/work/audit/admin DTOs.
- `src/services/adminAuditService.js` — `recordAudit`, `auditFromRequest`, `requestIp`.
- Portal services:
  - `adminPortalDashboardService.js` (dashboard, analytics, CSV)
  - `adminPortalWorkerService.js`, `adminPortalEmployerService.js`
  - `adminPortalJobService.js`, `adminPortalApplicationService.js`
  - `adminPortalReportService.js`, `adminPortalAnnouncementService.js`
  - `adminPortalSettingsService.js`, `adminPortalAuditService.js`
  - `adminPortalJarvisService.js`, `adminPortalAdminService.js`, `adminPortalAccountService.js`
- `src/services/adminSettingsRuntime.js` — reads security policy (session hours, password minimum,
  lockout threshold, MFA enforcement) so the Settings screen changes real behaviour.

### Models

- New: `Report.js`, `Announcement.js`, `AuditLog.js`, `Setting.js`, `JarvisEvent.js`.
- Extended (optional/backward-compatible): `Worker.js`, `Employer.js`, `Job.js`, `Application.js`,
  `Notification.js`.

### Auth and permissions

- `constants/adminRoles.js` — new permissions: `users.manage`, `jobs.manage`, `work.view`,
  `reports.manage`, `announcements.manage`, `analytics.view`, `jarvis.view`, `settings.manage`.
- `middleware/adminAuth.js` — new `requireSuperAdmin` guard.
- Staff Admin routes now use `requireSuperAdmin`; the Super Admin cannot be demoted, disabled,
  deleted or reset through those endpoints.
- Admin password validation accepts a configured minimum length (never below 12).
- Admin sessions respect the portal session-hours setting, capped by `ADMIN_SESSION_MAX_SECONDS`.
- Login lockout threshold and staff-MFA enforcement respect the portal security settings.

### JARVIS telemetry

- `assistantController.sendMessage` records metadata-only `JarvisEvent` rows.
- `AssistantContext` passes `inputMode` and `preferredLanguage`; voice commits are marked `voice`.
- No message text, transcript or personal content is stored.

### Tests

- `tests/adminPortal.unit.test.js` — 23 tests covering application/work mapping, job lifecycle and
  moderation, DTO shaping, pagination/date/CSV helpers, sensitive-settings confirmation, password
  policy, and Super-Admin-only authorization.

## Added — frontend

### Foundation

- `src/lib/cn.ts`, `src/types/adminPortal.ts`, `src/hooks/usePortalData.ts`.
- `src/services/adminPortalApi.ts` — typed resource clients.
- `src/services/adminApi.ts` — `adminPortalRequest`, `adminPortalDownload` (envelope-aware,
  CSRF-aware).
- `src/components/admin/portal/PortalUI.tsx` — shared portal UI kit.
- `tailwind.config.js` — portal palette, numeric brand/danger shades, success/warning, card shadows;
  existing tokens preserved.

### Shell

- Restyled `AdminShell`, `AdminSidebar` (permission-aware grouped navigation), `AdminTopNav`,
  `RequireAdmin`.

### Screens

- Rebuilt: `AdminDashboard`, `AdminWorkers`, `AdminWorkerDetail`, `AdminEmployers`,
  `AdminEmployerDetail`, `AdminJobs`, `AdminJobDetail`, `AdminApplications`,
  `AdminApplicationDetail`.
- New: `AdminWork`, `AdminReports`, `AdminAnnouncements`, `AdminAnalytics`, `AdminJarvis`,
  `AdminSettings`, `AdminAuditLogs`, `AdminAdmins`, `AdminAccount`.
- New route wrappers under `src/app/(admin)/admin/`: `work`, `reports`, `announcements`,
  `analytics`, `jarvis`, `settings`, `audit-logs`, `admins`, `account`.
- `AdminLogin`, `AdminSecurity` and the original auth flow remain the canonical login/MFA screens.

### UI constraints honoured

- No new runtime dependencies: icons use existing `react-icons`; charts use native SVG/CSS; dates use
  `Intl`; `cn` is local.
- No fake data or placeholder actions.

## Verification

Backend (`backend/`):

- `npm run check` — **151/151 JavaScript files pass**.
- `npm test` — **305 tests: 196 pass, 0 fail, 109 skipped**. The skipped tests require
  `MONGO_TEST_URI` (a disposable MongoDB); they are the pre-existing DB integration suites plus the
  portal-independent ones. Unit tests run without a database.

Frontend (`frontend/`):

- `npm run typecheck` — clean.
- `NEXT_PUBLIC_API_URL=http://localhost:5000 npm run build` — succeeds; all Worker, Employer and
  Admin routes are generated.

## Stability fixes

- Service worker (`public/sw.js`):
  - every `respondWith` branch now resolves to a real `Response`; cache/network misses no longer throw `Failed to convert value to 'Response'`;
  - offline navigation returns a dedicated offline page instead of the home page, so a failed navigation can never hydrate a different route's HTML;
  - cache version bumped to `hiremate-v3` to drop stale caches.
- Development mode (`src/app/providers.tsx`): an existing service worker and its caches are unregistered on startup, so a worker left behind by an earlier `next start` run cannot serve stale documents and cause hydration mismatches while using `next dev`.

## Intentionally unchanged

- Worker and Employer pages, APIs and workflows.
- Existing `/api/admin/*` read-only endpoints and their bare-JSON responses.
- Original Admin auth screens and cookie/MFA/session services (extended only with settings-driven
  values).
- No standalone models, auth code, seed data or demo records.
- No revenue metrics (the original app has no payment ledger; the UI says so).
