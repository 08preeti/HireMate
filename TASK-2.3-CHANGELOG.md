# Task 2.3 — Employer Management (read-only)

Scope: Super Admin → Employers only. No suspension, no edits, no other module. The Employer model and all Employer/Worker functionality are unchanged.

## Added
- **API** (behind `authenticateAdmin` + `users.view`; Super Admin always passes):
  - `GET /api/admin/employers` — real MongoDB list with `search` (company name/email), `jobActivity` (`with_jobs|no_jobs`), `registeredFrom`/`registeredTo` (YYYY-MM-DD, inclusive), `sort` (`newest|oldest|name|email`), `page`, `limit` (default 20, max 50). Each row has job, active-job, application and completed-work counts.
  - `GET /api/admin/employers/:id` — company info (name, email, registration date, job contact numbers and cities taken from their jobs), summary stats, posted jobs, applications received, completed work, and worker ratings/reviews with the average. Each list shows the latest 50 (reviews 20).
- The password hash is never selected; search text is regex-escaped; sorts/filters are whitelisted; no write routes exist.
- **UI:** `/admin/employers` (search, filters, sort, pagination, loading/empty/error states) and `/admin/employers/[id]`; worker names link to the Worker profile. "Employers" link in the sidebar, shown only with `users.view`.
- The Employer model has only name, email and password, so "company information" is those plus data derived from their jobs. Ratings come from workers' ratings of the employer on completed work, and show "No ratings yet" when none exist.

## Files
Created — backend: `utils/adminEmployerQuery.js`, `services/adminEmployerService.js`, `controllers/adminEmployerController.js`, `routes/adminEmployerRoutes.js`, `tests/adminEmployerQuery.test.js`, `tests/adminEmployers.test.js`. Frontend: `features/admin/AdminEmployers.tsx`, `features/admin/AdminEmployerDetail.tsx`, `app/(admin)/admin/employers/page.tsx`, `app/(admin)/admin/employers/[id]/page.tsx`.
Modified — `routes/adminRoutes.js` (mount), `types/admin.ts`, `services/adminApi.ts`, `components/admin/AdminSidebar.tsx`.

## Testing
- **Run here:** `tests/adminEmployerQuery.test.js` 7/7 and `tests/adminWorkerQuery.test.js` 8/8 pass; `node --check` passes on every backend `.js` file; the new frontend files show no type errors other than those caused by missing `node_modules`.
- **Not run here (no network → no dependencies or MongoDB):** `tests/adminEmployers.test.js` (9 integration tests), the other backend suites, `npm run typecheck`, `npm run build`.
- To run: `cd backend && npm install && MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-test npm test`, then `cd ../frontend && npm install && npm run typecheck && npm run build`.
