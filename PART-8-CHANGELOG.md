# Part 8 — Admin extras

Scope: sidebar badges, CSV export, bulk approve/suspend, suspended-user appeals, Super Admin recovery,
tests, and the docs/env clean-up. No placeholder buttons: every control below calls a real endpoint.

## Verification status (read this first)
| Check | Result |
|---|---|
| `node scripts/check.js` (syntax of all 160 backend files) | passed |
| `tests/adminPart8.unit.test.js` (20 tests: badge permissions, CSV escaping/injection, bulk validation, appeal rules) | **passed** |
| `tests/adminPart8.integration.test.js` (17 tests) | written, **not run**: needs MongoDB (`MONGO_TEST_URI`); the sandbox had none and no network for `npm install` |
| Older test suites | **not run** (their dependencies could not be installed). `toCsv` changed; the one existing test for it only uses text that is unaffected |
| Frontend | only syntax-checked (no `node_modules`); run `npx tsc --noEmit && npm run build` before shipping |

## 1. Sidebar badge counts
- `GET /api/admin/portal/badges` (any signed-in admin). Returns only the keys the admin may use; a missing key is "not allowed", never `0`.
  | key | needs | counts |
  |---|---|---|
  | `reports` | `reports.manage` | reports with status `open` (appeals included) |
  | `employers` | `users.view` | employers not verified and not suspended |
  | `jobs` | `jobs.view` | jobs with `moderationStatus: "pending"` |
- Permission rule is pure and unit-tested: `utils/adminBadgePermissions.js`. Counting: `services/adminPortalBadgeService.js`.
- UI: red pill in `AdminSidebar` (`99+` cap), refreshed every 60 s while the tab is visible and right after bulk actions / appeal decisions (`useAdminBadges`, `refreshAdminBadges`).
- Note: every employer that was never approved counts as pending (see NEXT-PHASE.md).

## 2. CSV export (Workers / Employers / Jobs)
- `GET /api/admin/portal/{workers|employers|jobs}/export?<same filters as the list>`. Registered before `/:id`.
- Permissions: `users.view` + new **`users.export`** (workers, employers); `jobs.view` + new **`jobs.export`** (jobs). Super Admin has both. Add them to staff in Admin -> Staff admins.
- Same filter code as the list screens (`buildWorkerFilter` / `buildEmployerFilter` / `buildJobFilter` were extracted, the lists use them too), so a filtered screen exports exactly what it shows.
- **CSV injection safe:** `toCsv` now neutralises any text cell that starts with `=`, `+`, `-`, `@`, tab or line break (after leading whitespace) by prefixing `'`. Numbers, booleans and dates are untouched; phone-style values like `+91 98765 43210` stay readable. Headers are protected too. This also hardens the existing Analytics export.
- Never exports password/OTP data (only the portal's own safe shapers are used). More than 10,000 matching rows returns 413 asking to narrow filters (no silent truncation).
- Every export writes an audit entry (`workers.exported` etc.) with row count and the string filters used.
- UI: "Export CSV" button on the three pages, shown only with the export permission, exports the current filters.

## 3. Bulk approve / suspend
- `POST /api/admin/portal/bulk/:entity` with `{ action, ids, reason?, confirmation: true }`. CSRF required.
  | entity | actions | permission |
  |---|---|---|
  | workers | suspend | `users.manage` |
  | employers | approve (= verify), suspend | `users.manage` |
  | jobs | approve, suspend (moderation) | `jobs.manage` |
- Rules (`utils/adminBulkGuards.js`): `confirmation` must be exactly `true`; suspend needs a reason of 5+ characters; 1-50 unique valid ids; action must be allowed for the entity.
- Each item runs through the same single-item service as the one-by-one buttons, so it gets its **own audit entry** (`worker.suspended`, `employer.approved`, `job.approve`, ...), each stamped with `bulk: true` and a shared `bulkId`. One extra summary row `bulk.<entity>.<action>` records counts and failed ids.
- Items are independent: failures (already suspended, missing, suspended employer being approved, ...) are returned per item and never stop the others.
- New `approveEmployer` service. Approving a suspended employer is refused (reactivate first).
- UI: row checkboxes (selection resets on page/filter change), a bulk bar, and a dialog with the item list, reason (suspend) and an explicit "I confirm" checkbox; afterwards a result summary lists each failure.

## 4. Appeals
- **Suspension is now enforced.** Before Part 8 nothing checked `status: "suspended"` for Workers/Employers (verified by search), so a suspended user could keep using the app. `authenticate` now answers a suspended account with `403 { code: "ACCOUNT_SUSPENDED" }`; the tracking socket refuses them too. Only `GET /api/auth/me` and `/api/appeals/*` stay open to them.
- User API: `GET /api/appeals/mine` (state, eligibility, latest appeal + decision), `POST /api/appeals` `{ message }` (20-2000 chars; one pending at a time; 24 h cool-down after a denial; 5 requests/hour).
- Stored as a `Report` with `type: "appeal"`, `category: "appeal"`, reporter = subject = the account. Old reports without `type` are treated as reports. Reports list has a Type filter and an "Appeal" badge.
- Admin decision: `POST /api/admin/portal/reports/:id/appeal-decision` `{ decision: "approve"|"deny", message, confirmation: true }`.
  - approve: needs `reports.manage` **and** `users.manage`; reactivates through the normal reactivate service (so `worker.reactivated` is audited, tagged `viaAppeal`), report -> `resolved`.
  - deny: `message` required; account stays suspended; report -> `rejected`.
  - `message` is shown to the user. Internal discussion stays in private notes. The generic status endpoint can no longer close an appeal (it would skip reactivation and the notification).
- Notification on decision (`appeal_approved` / `appeal_denied`, with real-time push). A denied user cannot open the notification list, so the same text is on the `/account-suspended` page.
- The internal **suspension reason is never shown to the user** (the admin UI says it is not sent to them).
- UI: `/account-suspended` (status, form, latest decision, refresh, sign out); the API client redirects there on `ACCOUNT_SUSPENDED`. Admin: decision panel inside the report detail with a confirm step.

## 5. Super Admin recovery
Why not a "forgot password" link: there is no email service, and the Super Admin must not be resettable by anyone who merely reaches the site. Recovery needs **proof of server access**.
1. Operator runs `cd backend && npm run admin:recover` (asks "yes"; `--yes` to skip; `--cancel` to revoke). It prints a single-use token once. Valid 15 minutes, only its SHA-256 hash is stored, one outstanding token (a new one replaces the old).
2. Super Admin opens `/admin/recover` (link on the sign-in page), enters email, token, new password and, when MFA is on, an authenticator code **or** an unused MFA recovery code.
- **MFA is not weakened:** the code is mandatory when MFA is enabled, uses the same replay protection and failed-attempt lockout as sign-in, and MFA is never disabled or reset.
- **Sessions are not weakened:** success calls `revokeAllSessions` (bumps `tokenVersion`, revokes every session, kills pending MFA challenges), clears the lockout, and **never signs anyone in**: no cookies are set; the admin signs in normally (password + MFA).
- Token: expires, locks after 5 wrong guesses, deleted atomically on use (a concurrent second request fails). Weak passwords are rejected *before* the token or MFA code is spent. Same password as current is refused. Unknown email, no token, wrong token and staff accounts all return the same generic error. Route is rate-limited like MFA verification (`adminMfaLimiter`).
- Staff admins are not covered (the Super Admin already resets them). Audit: `admin.recovery_issued`, `admin.password_recovered`, plus login-activity events (`password_recovery_issued/cancelled`, `password_recovered`, `password_recovery_failed`).
- Not automated on purpose: losing the password **and** every MFA device and recovery code. That remains a manual database operation.
- `npm run admin:unlock` is unchanged (it only clears a lockout).

## 6. Tests
- `tests/adminPart8.unit.test.js` (runs anywhere): badge permissions incl. disabled admin and "manage without view"; CSV neutralisation, phone numbers, quoting; bulk validation; appeal eligibility/cool-down.
- `tests/adminPart8.integration.test.js` (needs `MONGO_TEST_URI`): badge counts for Super vs staff and live permission changes; export permission matrix, filters, escaping, no password leak, audit row; bulk per-item audit + shared `bulkId`, partial failure, confirmation/reason/CSRF/permission rejections and "nothing changed"; appeal flow (blocked everywhere but appeal API, validation, duplicate, appears in Reports, deny needs message, status-endpoint back door closed, approve permission, reactivation + audit + notification, cool-down); recovery (MFA enforced, sessions dead, MFA intact, single use, attempts lock, expiry, staff refused, cancel).

## Files
**New (backend):** `models/AdminRecoveryToken.js`, `services/{adminPortalBadgeService,adminPortalExportService,adminPortalBulkService,adminRecoveryService,appealService}.js`, `utils/{adminBadgePermissions,adminBulkGuards,appealRules}.js`, `controllers/appealController.js`, `routes/appealRoutes.js`, `scripts/recoverAdmin.js`, `tests/adminPart8.{unit,integration}.test.js`
**Changed (backend):** `constants/adminRoles.js`, `utils/adminPortalUtils.js`, `middleware/authenticate.js`, `models/{Report,Notification,AdminLoginActivity}.js`, `services/{adminAuditService,adminMfaService,adminPortalWorkerService,adminPortalEmployerService,adminPortalJobService,adminPortalReportService,notificationService,trackingSocket}.js`, `controllers/{adminPortalController,adminAuthController,sessionController}.js`, `routes/{adminPortalRoutes,adminAuthRoutes,sessionRoutes,index}.js`, `package.json`, `.env.example`
**New (frontend):** `hooks/useAdminBadges.ts`, `components/admin/portal/BulkTools.tsx`, `features/admin/AdminRecover.tsx`, `app/(admin)/admin/recover/page.tsx`, `features/account/AccountSuspended.tsx`, `app/account-suspended/page.tsx`, `services/appeals.ts`
**Changed (frontend):** `types/adminPortal.ts`, `types/notifications.ts`, `services/{adminPortalApi,adminApi,api}.ts`, `components/admin/{AdminSidebar}.tsx`, `components/admin/portal/PortalUI.tsx`, `components/layout/AppShell.tsx`, `components/notifications/NotificationItem.tsx`, `lib/notificationTargets.ts`, `features/admin/{AdminWorkers,AdminEmployers,AdminJobs,AdminReports,AdminAdmins,AdminLogin}.tsx`
**Docs:** `PART-8-CHANGELOG.md`, `README.md`, `SETUP.md`, `NEXT-PHASE.md`

## Docs / env clean-up
- README pointed to `LANGUAGE-CHANGES.md`, which is **not in the package** (dead link). The link is removed; the README now names the real files in `frontend/src/i18n/`. If you do have that file, drop it in and re-add the link.
- `backend/.env.example`: added `MONGODB_DB_NAME`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `EASY_PEASY_API_KEY`, `EASY_PEASY_API_URL`, `GEOAPIFY_URL`, `AI_BASE_URL`, `VACANCY_TRANSACTIONS` (semantics checked against `config/env.js` / `vacancyService.js`). **Bug fixed:** the example had `GEOAPIFY_API_KEY=https://api.geoapify.com/v1/geocode/search`, a URL in the key slot (the code ignores values starting with `http`); the key is now empty and the URL lives in `GEOAPIFY_URL`.

## Behaviour changes to be aware of
1. Suspended Workers/Employers are now really blocked (see 4). Anyone currently marked suspended will hit the appeal screen on their next request.
2. `toCsv` prefixes `'` to formula-looking text, including in the Analytics export.
3. New permissions `users.export` / `jobs.export` are not granted to existing staff admins.
