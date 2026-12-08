# Task 2.4 — Job Management (read-only)

Scope: Admin → Jobs only. No moderation, no edits, no status changes. The Job and Employer models, job posting, job search and the job lifecycle statuses (`active`, `filled`, `closed`, `completed`) are unchanged.

## Added
- **API** (behind `authenticateAdmin` + `jobs.view`; Super Admin always passes; `users.view` alone is not enough):
  - `GET /api/admin/jobs` — real MongoDB list. Filters: `search` (title in any language, company, employer email, location, city, category, skills), `status`, `jobType`, `category`, `employerId`, `postedFrom`/`postedTo` (YYYY-MM-DD, inclusive). `sort` (`newest|oldest|salary_high|salary_low|title`), `page`, `limit` (default 20, max 50). Each row has title, employer, category, location, salary, job type, vacancies/filled, lifecycle status and application count.
  - `GET /api/admin/jobs/filters` — real categories for the filter dropdown.
  - `GET /api/admin/jobs/:id` — full job (title, description, category, skills, location and address, pay, schedule, vacancies, job type, perks, job contact), existing lifecycle status with its dates, employer information (company, email, registered date, jobs posted) and application counts by status.
- Status, job type and sort values are whitelisted against the existing constants; search text is regex-escaped; photo bytes and the employer password hash are never selected; there are no write routes.
- **UI:** `/admin/jobs` (search, filters, sort, pagination, loading/empty/error states) and `/admin/jobs/[id]` (loading, not-found and error-with-retry states). "Jobs" sidebar link, shown only with `jobs.view`. The employer page links its posted jobs to the job page when the admin has `jobs.view`; the job page links to the employer (needs `users.view`) and to that employer's other jobs.

## Files
Created — backend: `utils/adminJobQuery.js`, `services/adminJobService.js`, `controllers/adminJobController.js`, `routes/adminJobRoutes.js`, `tests/adminJobQuery.test.js`, `tests/adminJobs.test.js`. Frontend: `features/admin/AdminJobs.tsx`, `features/admin/AdminJobDetail.tsx`, `app/(admin)/admin/jobs/page.tsx`, `app/(admin)/admin/jobs/[id]/page.tsx`.
Modified — `routes/adminRoutes.js` (mount), `types/admin.ts`, `services/adminApi.ts`, `features/admin/adminFormat.ts` (salary/job-type helpers), `components/admin/AdminSidebar.tsx`, `features/admin/AdminEmployerDetail.tsx` (job links only).

## Notes
- Skills are stored as one text field, so the page splits them on commas/semicolons/new lines for display.
- Job titles, descriptions and locations are shown in English, falling back to Hindi/Marathi if English is empty.

## Testing
- **Run here:** `tests/adminJobQuery.test.js` 10/10 pass (plus the Worker and Employer query tests, 15/15); `node --check` passes on every backend `.js` file including the new ones; the new frontend files type-check against minimal React/Next stubs with no job-related type errors.
- **Not run here (no network → no dependencies, no MongoDB):** `tests/adminJobs.test.js` (9 integration tests, written but skipped), the other backend suites, `npm run typecheck`, `npm run build`.
- To run: `cd backend && npm install && MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-test npm test`, then `cd ../frontend && npm install && npm run typecheck && npm run build`.
