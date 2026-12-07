# Task 2.5 — Application Management (read-only)

Scope: Admin → Applications only. No accept / reject / cancel / edit. The Application, Worker, Employer and Job models and all existing application workflows are unchanged.

## Added
- **Permission:** `applications.view` (added to `constants/adminRoles.js`; Super Admin always passes; `users.view` / `jobs.view` alone are not enough). Grant it to Staff Admins explicitly.
- **API** (`authenticateAdmin` + `applications.view`, GET only):
  - `GET /api/admin/applications` — real MongoDB list. `search` (worker name/phone, employer name/email, job title/company/category, applicant name/contact, or a 24-char application ID), `status`, `jobId`, `employerId`, `workerId`, `appliedFrom`/`appliedTo` (YYYY-MM-DD, inclusive), `reviews` (`rated|unrated`), `sort` (`newest|oldest|updated`), `page`, `limit` (default 20, max 50).
  - `GET /api/admin/applications/:id` — application, full timeline (oldest first), worker, employer, job, and both reviews (employer→worker, worker→employer).
- Query values are whitelisted, search text is regex-escaped. Passwords, OTPs, photo bytes and live GPS coordinates are never selected (only whether location sharing was allowed). The list omits phone numbers and messages. Worker phone appears on the detail page, as in Worker management.
- Deleted workers/jobs/employers do not hide an application; older records with no stored timeline show one derived "submitted" entry.
- **UI:** `/admin/applications` (search, filters, sort, pagination, loading/empty/error states) and `/admin/applications/[id]` (loading, not-found, error-with-retry). "Applications" sidebar link (needs `applications.view`). Permission-gated links from the Job, Worker and Employer detail pages; the list accepts `?jobId=`, `?workerId=`, `?employerId=`.

## Files
Created — backend: `utils/adminApplicationQuery.js`, `services/adminApplicationService.js`, `controllers/adminApplicationController.js`, `routes/adminApplicationRoutes.js`, `tests/adminApplicationQuery.test.js`, `tests/adminApplications.test.js`. Frontend: `features/admin/AdminApplications.tsx`, `features/admin/AdminApplicationDetail.tsx`, `app/(admin)/admin/applications/page.tsx`, `app/(admin)/admin/applications/[id]/page.tsx`.
Modified — `constants/adminRoles.js`, `routes/adminRoutes.js`, `middleware/adminAuth.js` (cookie values are now trimmed after decoding — fixes a failing Phase 1 test), frontend `types/admin.ts`, `services/adminApi.ts`, `features/admin/adminFormat.ts`, `components/admin/AdminSidebar.tsx`, and link-only edits to `AdminJobDetail.tsx`, `AdminWorkerDetail.tsx`, `AdminEmployerDetail.tsx`.

## Testing (all run against real MongoDB 8.0)
- Backend: 282 tests, 278 pass. New: 12 unit + 10 integration (auth, permissions, token separation, search/filters/pagination, detail, 404s, deleted records, no private data leaked, no write routes, viewing changes no data). `npm run check` passes on all 127 files.
- Frontend: `npm run typecheck` clean, 9/9 existing tests pass, `next build` succeeds (needs `NEXT_PUBLIC_API_URL`).
- End-to-end: the real components + real `adminApi` client + real Express/MongoDB rendered in jsdom — 31 checks (loading, pagination, search, filters, empty, error/retry, 403, scoped list, detail, timeline order, reviews, 404, zero write requests). Not run in a real browser.

## Known failures (already present before this task, unrelated)
- `ttsService` — needs internet access to Microsoft's speech service.
- `notifications.integration` — "turning off job-match alerts…".
- `workLifecycle` / `integrity` — call `svc.rateEmployer`, which does not exist (worker→employer rating is not implemented). Left alone to avoid changing application workflows.

## Run
`cd backend && npm install && MONGODB_URI=... JWT_SECRET=... MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-test npm test`
`cd frontend && npm install && npm run typecheck && NEXT_PUBLIC_API_URL=http://localhost:5000 npm run build`
