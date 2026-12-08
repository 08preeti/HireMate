# Task 2.2 — Worker Management (read-only)

Scope: Super Admin → Workers only. No suspension, no edits, no other module. Worker/Employer code and the Worker model are unchanged.

## Added
- **API** (all behind `authenticateAdmin` + `users.view`; Super Admin always passes):
  - `GET /api/admin/workers` — real MongoDB list with `search` (name/phone/skills/location), `skill`, `location`, `availability` (`available|unavailable`), `minRating`, `minExperience`, `sort` (`newest|oldest|rating|experience|name`), `page`, `limit` (default 20, max 50). Returns `workers` + `pagination` and each worker's application count.
  - `GET /api/admin/workers/:id` — profile (skills, experience, location, service areas, availability, rating, about), work stats and application history (latest 100, with job, company, pay, status, rating/review).
- Search text is regex-escaped; sort and filters are whitelisted; OTP/credential fields are never selected. No write routes exist.
- **UI:** `/admin/workers` (search, filters, sort, pagination, loading/empty/error states) and `/admin/workers/[id]` (profile, stats, application history). "Workers" link in the admin sidebar, shown only with `users.view`.

## Files
Created — backend: `utils/adminWorkerQuery.js`, `services/adminWorkerService.js`, `controllers/adminWorkerController.js`, `routes/adminWorkerRoutes.js`, `tests/adminWorkerQuery.test.js`, `tests/adminWorkers.test.js`. Frontend: `features/admin/AdminWorkers.tsx`, `features/admin/AdminWorkerDetail.tsx`, `components/admin/StatusBadge.tsx`, `app/(admin)/admin/workers/page.tsx`, `app/(admin)/admin/workers/[id]/page.tsx`.
Modified — `routes/adminRoutes.js` (mount), `types/admin.ts`, `services/adminApi.ts`, `components/admin/AdminSidebar.tsx`, `features/admin/adminFormat.ts` (`formatDate`), `features/admin/AdminDashboard.tsx` (now uses shared `StatusBadge`; no behaviour change).

## Testing
- **Run here:** `tests/adminWorkerQuery.test.js` — 8/8 pass (bounds, junk input, regex escaping, filter building); `node --check` on every new/edited backend file.
- **Not run here (no network → dependencies and MongoDB unavailable):** `tests/adminWorkers.test.js` (9 tests: auth, permissions, list/search/filters/pagination, detail, 404s, no write routes), the other backend suites, `npm run typecheck`, `npm run build`.
- To run: `cd backend && npm install && MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-test npm test`, then `cd ../frontend && npm install && npm run typecheck && npm run build`.
