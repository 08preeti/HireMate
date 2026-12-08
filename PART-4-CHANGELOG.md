# Part 4 Changelog — Employer approval and verification

Scope: employer approval only. Part 5 not started.

## What changed

1. **Approval gate** — if `moderation.requireApprovalForNewEmployers` is on, a newly registered employer gets
   `status: "pending"`. `createJob` now checks the employer first, so every path that posts a job (web form,
   assistant, tools) is blocked with `403` and a clear message ("Your employer account is waiting for admin approval…",
   or for rejected: "…was not approved: <reason>…"; response also carries `code: "EMPLOYER_NOT_APPROVED"`).
   Setting off: new employers are `active`, exactly as before. Pending/rejected employers can still log in and use
   the dashboard.
2. **Admin Employers** (existing page): Status filter gains *Pending approval* and *Rejected* (the existing
   *Verification* filter is kept). Pending rows have **Approve** / **Reject**; rejected rows can be approved again.
   Reject asks for a reason (min 5 chars, server-enforced). Approve sets `status: active` and the existing
   `Employer.verified = true`; reject sets `verified = false`. New endpoints:
   `POST /api/admin/employers/:id/approve` and `/reject` (same permission and CSRF as suspend).
3. **Notifications** — employer gets an in-app notification (`employer_approved` / `employer_rejected`).
   The rejection one includes the reason; nothing about the admin is shared.
4. **Dashboard banner** — `GET /api/employer/dashboard` returns `account { status, verified, rejectionReason }`;
   new `EmployerStatusBanner` shows Pending (amber), Rejected with reason (red), Verified (green).
5. **No migration** — a missing/unknown `status` is treated as active everywhere (`effectiveEmployerStatus`),
   and the admin "Active" filter includes such employers.
6. **Audit log** — `employer.approved` and `employer.rejected` (module `employers`, rejection reason in details).

Guards added so approval can't be bypassed: suspend is refused for pending/rejected employers, and reactivate
is refused unless the employer is actually suspended (it used to set any employer to active).

## Files

Backend — changed: `models/Employer.js`, `models/Notification.js`, `services/jobService.js`,
`services/employerAuthService.js`, `services/employerService.js`, `services/notificationService.js`,
`services/adminPortalEmployerService.js`, `services/adminPortalShapers.js`, `controllers/adminPortalController.js`,
`routes/adminPortalRoutes.js`.
Backend — new: `utils/employerApproval.js`, `services/employerApprovalService.js`,
`tests/employerApproval.unit.test.js`, `tests/employerApproval.integration.test.js`.
Frontend — changed: `features/admin/AdminEmployers.tsx`, `features/admin/AdminEmployerDetail.tsx`,
`features/employer/EmployerDashboard.tsx`, `services/adminPortalApi.ts`, `types/adminPortal.ts`, `types/api.ts`,
`types/notifications.ts`, `components/notifications/NotificationItem.tsx`, `lib/notificationTargets.ts`.
Frontend — new: `components/employer/EmployerStatusBanner.tsx`.

**Part 3 overlap:** the uploaded zip did not contain the Part 3 files. `Notification.js`, `notificationService.js`,
`notifications.ts`, `NotificationItem.tsx` and `notificationTargets.ts` are shared with Part 3, so the copies here
contain **Part 3 + Part 4 changes together**. Use these versions; don't overwrite them with the Part 3 ones.

## Tests

- `employerApproval.unit.test.js` — missing status = active; pending/rejected block with the right message;
  rejection reason required.
- `employerApproval.integration.test.js` — setting on → pending and cannot post (403 + message); setting off → active
  and posts; after approve can post, verified, notified, audited; reject needs a reason (blank/short refused, state
  unchanged), reason stored, shown in notification and in the post-block message, audited; rejected → approved works;
  legacy employer with no status field can post; admin filters; suspend/reactivate cannot bypass approval.
  Same harness as Part 3 (`MONGO_TEST_URI` or in-memory MongoDB, skips if neither).

Run: `cd backend && npm install && npm test`

**Not verified here:** no network in the sandbox, so only the 3 pure unit tests were run (passing). The 6 DB tests
and the frontend type-check/build still need one run on your machine.

## Notes

- If the setting is switched off later, employers who are already pending stay pending until an admin approves or
  rejects them (so toggling the setting cannot release or re-block people).
- `suspended` is shown in the admin UI as blocking job posting, but nothing in the backend enforces it (not changed here).
- Banner and admin text are English only.
