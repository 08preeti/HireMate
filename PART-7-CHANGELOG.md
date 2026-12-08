# Part 7 — Complete audit logging

Scope: audit views and exports, store before/after for key changes without ever storing secrets, and
expose the new event types in the Audit logs page. Part 8 not started.

> Note: the uploaded zip did not contain the Part 6 files, so this part was built on the zip as
> uploaded. It does not touch any file Part 6 changed (`server.js`, `env.js`, `Announcement.js`,
> `adminPortalAnnouncementService.js`), so the two parts merge without conflicts.

## 1. What is now logged (all through `recordAudit`)

New `type` on every audit row: `action` (a change, the default), `view`, `export`. Views have their
own type so reviewers can filter the noise.

| Event | action | module | type |
|---|---|---|---|
| Worker detail opened | `worker.viewed` | workers | view |
| Employer detail opened | `employer.viewed` | employers | view |
| Application detail opened | `application.viewed` | applications | view |
| Dashboard opened | `dashboard.viewed` | dashboard | view |
| Analytics opened | `analytics.viewed` | analytics | view |
| JARVIS telemetry opened | `jarvis.viewed` | jarvis | view |
| Audit log list opened | `audit.viewed` | audit | view |
| Single audit record opened | `audit.record_viewed` | audit | view |
| CSV export downloaded | `analytics.exported` | analytics | export |

- Exports record export type, date range, **row count** and byte size. Every download is logged;
  a rejected request (bad type/range) logs nothing.
- Audit-list views store the filters used; the free-text search is stored only as `search: true`
  because it may contain an email or phone number.
- Views are written only after the read succeeded, and a failure to write a view entry never fails
  the read.
- Repeat views by the same admin of the same thing are collapsed to one entry per window
  (60 s for detail pages, 5 min for dashboard/analytics/JARVIS/audit list), so auto-refreshing pages
  and paging through the audit log do not flood the trail. Exports and changes are never collapsed.
- Dashboard "recent activity" now excludes `view` rows.

## 2. Before / after values

New `before` and `after` fields on the audit row.
- **Suspend / reactivate (worker, employer):** `status`, `suspensionReason`, `suspendedAt` only.
  No contact details or credentials are copied.
- **Job moderation:** `moderationStatus`, `moderationReason`.
- **Settings:** a real diff of the whole settings document — only fields that changed, nested, for any
  section (replaces the old partial `details.previous`). A save that changes nothing stores no
  before/after.

**Secrets never reach the trail.** Everything passes through `utils/auditSanitizer.js` inside
`recordAudit` (so every existing and future caller is covered):
- keys that look like secrets are replaced with `[redacted]` at any depth (password, token, secret,
  hash, otp/totp, recovery codes, csrf, cookie, authorization, api/private key, credential, salt);
- secret-looking values (JWTs, bcrypt hashes, `Bearer …`) are redacted even under an innocent key;
- policy numbers that merely contain the word (`passwordMinLength`, `enforceMfaForAdmins`,
  `maxLoginAttemptsPer15Minutes`) are kept via an explicit allow-list;
- output is JSON-safe and capped (depth, keys, items, string length); Mongo-unsafe keys are fixed.

## 3. Audit logs page
- New **Event type** filter (All / Changes / Views / Exports); `GET /audit?type=` (400 on an invalid
  value). Rows written before this change have no `type` and count as Changes.
- `GET /audit/options` now returns `types` and always includes the new view/export actions and the
  `audit` module, so they appear in the Action/Module filters even before the first one is recorded.
- Detail modal shows a type badge and Before / After panels.

## Files
New
- `backend/src/constants/auditEvents.js`
- `backend/src/utils/auditSanitizer.js`
- `backend/tests/auditSanitizer.test.js`
- `backend/tests/auditLogging.integration.test.js`

Changed
- `backend/src/models/AuditLog.js` (`type`, `before`, `after`, `{type, occurredAt}` index)
- `backend/src/services/adminAuditService.js` (sanitizing `recordAudit`, `recordAdminEvent`)
- `backend/src/controllers/adminPortalController.js`
- `backend/src/services/adminPortalAuditService.js`, `adminPortalShapers.js`,
  `adminPortalDashboardService.js` (`buildAnalyticsExport` returns the row count;
  `exportAnalyticsCsv` unchanged for callers), `adminPortalWorkerService.js`,
  `adminPortalEmployerService.js`, `adminPortalJobService.js`, `adminPortalSettingsService.js`
- `frontend/src/features/admin/AdminAuditLogs.tsx`, `frontend/src/types/adminPortal.ts`

No migration: new fields are optional and the new index builds automatically.

## Tests (17 new)
`auditSanitizer.test.js` (no DB, 7): key and value redaction, policy-key allow-list, JSON safety and
caps, changed-only diff, redacted diff, snapshots.

`auditLogging.integration.test.js` (real HTTP, real admin login + MFA, needs `MONGO_TEST_URI`, 10):
- CSV export creates an `export` entry with type, range, row count, bytes; repeat exports each logged;
  rejected export logs nothing
- suspend / reactivate (worker, employer) store before/after; the worker OTP, employer password hash,
  phone and email never appear anywhere in the audit collection
- job moderation and settings changes store before/after (settings: changed fields only, `CONFIRM`
  phrase not stored)
- `recordAudit` strips passwords, tokens, hashes, JWTs from details/before/after
- worker, employer, application, dashboard, JARVIS, audit list and audit record views are logged as
  `view`; search text is not stored; repeat views collapse; failed reads log nothing
- `type` filter works (views / exports / changes; legacy rows count as changes; invalid → 400)
- options list the new actions and types; dashboard recent activity excludes views

Results: 17/17 new tests pass on MongoDB 8. Full suite 293/299; the same 6 failures
(`conversationalEngine`, `integrity.integration`, `location.integration`, job-match alerts, TTS,
reviews) fail identically on the untouched original zip. `npm run check` and the frontend
`tsc --noEmit` are clean.

## Not covered (outside the requested list)
Job, report, work-record and announcement detail views, and list pages (workers, jobs, …), are not
logged as views. Adding one is a single `recordAdminEvent` call in the controller.