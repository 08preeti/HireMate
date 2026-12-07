# Part 3 Changelog — Reports end-to-end

Scope: Reports only. Part 4 not started.

## What changed

1. **Real Report documents** — `jobService.reportJob` no longer `console.log`s. It now calls the new
   `services/reportService.js#createReport`, which writes a document into the **existing** `Report`
   model: reporter (`reporterId` + `reporterType`, plus name/email/phone snapshot), target
   (`subjectType` = `job` / `worker` / `employer`, `subjectId`, `subjectLabel`), reason (`description`),
   and `priority` from `Setting.moderation.defaultReportPriority` (falls back to `medium`).
   `POST /api/jobs/report/:id` keeps working for workers and now also returns a `reference`.
2. **Employer reporting** — new `POST /api/reports` `{ targetType, targetId, reason, category? }` for both roles.
   Workers may report `job` / `employer`; employers may report `worker` / `job` (not their own job).
   UI: **"Report this worker"** on the applicant profile (`ApplicantProfile.tsx`, shown in Applications and
   Active Work) using the new `ReportDialog`.
3. **Duplicate / spam protection**
   - One open report per reporter + target: a `openKey` field + partial unique index (only while the
     report is `open` / `under_review`). Closing a report frees the slot (model `pre("save")` hook, so the admin
     status flow needs no special handling). Returns `409`. Simultaneous double-submits are caught by the index.
   - HTTP rate limit `reportLimiter`: 5 reports / 15 min per account, shared by both report routes → `429`.
   - DB-backed backstop: max 20 reports / account / 24 h (survives restarts and multiple instances) → `429`.
4. **Admin Reports page** — uses the existing screen and API; no new model/screen. The admin DTO now includes
   `reporterId` and `reporterPhone`; the detail view shows name, phone, email and id. Search also matches phone.
5. **Notify reporter on close** — when an admin sets a report to `resolved` or `rejected` ("dismiss" = the existing
   `rejected` status), `notifyReportClosed` creates an in-app notification (`report_resolved` /
   `report_dismissed`) for the reporter only. Deduped per report. Message is generic: it contains the reference
   and subject label, never admin notes, resolution text or admin names. Reports with no `reporterId`
   (created before Part 3) are closed normally without a notification.
6. **Privacy rule** — the reporter's identity is exposed only by the admin endpoints. The reporter's own receipt
   is `{ success, message, reference }`; the reported person is never notified and no non-admin endpoint returns reports.

## Files

Backend — changed: `models/Report.js`, `models/Notification.js`, `middleware/rateLimiter.js`,
`services/jobService.js`, `services/notificationService.js`, `services/adminPortalReportService.js`,
`routes/jobRoutes.js`, `routes/index.js`.
Backend — new: `services/reportService.js`, `utils/reportRules.js`, `controllers/reportController.js`,
`routes/reportRoutes.js`, `tests/reports.unit.test.js`, `tests/reports.integration.test.js`.

Frontend — changed: `features/employer/applications/ApplicantProfile.tsx`, `features/jobs/JobDetails.tsx`
(shows the server's message for duplicate / rate-limit instead of a generic alert), `features/admin/AdminReports.tsx`,
`types/adminPortal.ts`, `types/notifications.ts`, `components/notifications/NotificationItem.tsx`,
`lib/notificationTargets.ts`.
Frontend — new: `services/reports.ts`, `components/ui/ReportDialog.tsx`.

## Tests

- `reports.unit.test.js` — reason validation, who-can-report-what, reference format, rate limit returns 429.
- `reports.integration.test.js` — report is stored with reporter/target/reason/priority; employer reports;
  duplicate blocked (also under simultaneous submits); re-report allowed after closing; daily cap;
  identity visible to admin only and target never notified; resolve and dismiss notify the reporter once
  with no admin details; legacy report still closable.
  Uses `MONGO_TEST_URI` if set, otherwise an in-memory MongoDB (`mongodb-memory-server`, already a devDependency);
  skips if neither is available.

Run: `cd backend && npm install && npm test`

**Not verified here:** the sandbox had no network, so only the 3 pure unit tests were executed (passing).
The rate-limit test and all DB tests, plus the frontend type-check/build, still need one run on your machine.

## Notes and limits

- The new partial unique index builds on first start. Existing reports have no `openKey`, so nothing conflicts.
- The HTTP limiter is in-memory per server instance; the 20/day DB cap is the cross-instance backstop.
- Employers cannot open other employers' jobs in the UI, so "employer reports a job" is API-only for now.
  Worker → employer reporting is also API-only (worker UI still reports jobs).
- `ReportDialog` text is English only; notification text falls back to the server's English copy.
- The old optional `reporterPhone` field sent by the worker job form is ignored; the account's own phone is stored.
