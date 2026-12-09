# What the next phase needs to continue

Parts 1-8 are in. Part 8 (admin extras) is described in [`PART-8-CHANGELOG.md`](PART-8-CHANGELOG.md).

## Ready to build on
- `Admin` model (`accountType`, `status`, `permissions`, `tokenVersion`), single-Super-Admin DB index.
- `authenticateAdmin` + `requireAdminPermission(...perms)` + `requireAdminCsrf` (`backend/src/middleware/adminAuth.js`).
- Permission catalogue in `backend/src/constants/adminRoles.js` (Part 8 added `users.export`, `jobs.export`).
- `revokeAllSessions(adminId)` bumps `tokenVersion`: call it on disable, permission change or password reset.
- Audit: `auditFromRequest(req, ...)`. Set `req.auditContext = { ... }` to stamp extra fields on every record (bulk actions use it).
- Sidebar: add an entry to `NAV` in `AdminSidebar.tsx`; give it `badge: "<key>"` and add that key to `BADGE_PERMISSIONS` + `COUNTERS` for a count.
- Row selection + bulk: `useRowSelection`, `BulkBar`, `BulkDialog`, `ExportButton` in `components/admin/portal/BulkTools.tsx`; server rules in `utils/adminBulkGuards.js`.
- Appeals are `Report` documents with `type: "appeal"`; decide them with `POST /api/admin/portal/reports/:id/appeal-decision`.
- Suspended users: `authenticate` answers 403 `ACCOUNT_SUSPENDED`; only `authenticateAllowSuspended` routes (`/api/auth/me`, `/api/appeals/*`) are open to them.

## Do first (nothing from Part 8 could be run where it was written)
1. `cd backend && npm install && npm test` (unit tests run without a database).
2. `MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-part8-test npm test` for `tests/adminPart8.integration.test.js` and the older integration suites.
3. `cd frontend && npm install && npx tsc --noEmit && npm run build` (the Part 8 frontend was only syntax-checked).
4. Smoke test by hand: suspend a test worker, sign in as them (you should land on `/account-suspended`), send an appeal, decide it in Admin -> Reports.
5. Rehearse `npm run admin:recover` on a staging database before you need it.

## Known gaps / candidates for the next part
- Employers start unverified, so the "pending employers" badge counts every employer that has never been approved. Approve them in bulk once, or add a `verifiedAt` cut-off if you only want new sign-ups counted.
- Recovery when BOTH the password and every MFA device/recovery code are lost is intentionally not automated (it would weaken MFA). It remains a deliberate database operation by the operator.
- `adminCors` in `backend/src/app.js` only allows `GET, POST, OPTIONS`, yet Announcements/Settings use `PATCH`/`PUT`/`DELETE`. This only matters when the frontend and API are on different origins: add those methods if you see CORS errors there.
- Admin email alerts / IP allow-list / per-admin concurrent-session limit (still optional hardening).
- QR code for MFA enrolment (needs a QR library; update lockfiles).
- A single "Verify" button on the employer detail page (today approval happens through bulk select).
- Appeal decisions are English-only in notifications (the admin's message is free text); localise the fixed parts if needed.
