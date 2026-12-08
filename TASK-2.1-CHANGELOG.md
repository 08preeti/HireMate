# HireMate Super Admin Portal — Task 2.1 Changelog (Admin Dashboard)

Scope: the Admin Dashboard only. No other Admin module, and no Worker / Employer code, was changed.

> **Verification status — please read.** This build environment has no network access, so `npm install` could not
> run and neither the backend test suites, `tsc` against real React types, nor `next build` could be executed.
> What *was* verified: all new/edited backend files pass `node --check`; the new frontend code was type-checked
> with `tsc` and the only errors reported are those caused by missing `node_modules` (React / react-icons types).
> You must run the commands under "Run & verify" before relying on this build.

## What was added
- **`GET /api/admin/dashboard/overview`** — one authenticated call returning:
  - `totals`: `workers`, `employers`, `jobs`, `applications`, `activeWork`, `completedWork`
  - `recent`: the 5 newest workers, employers, jobs and applications (newest first)
  - `generatedAt`
- **Definitions** (read from MongoDB at request time, no cached or dummy data):
  - Active Work = applications whose status is in `ACTIVE_WORK_STATUSES` (`confirmed`, `on_the_way`, `arrived`) — the existing constant in `constants/workRules.js`.
  - Completed Work = applications with status `completed`.
- Recent lists expose only display fields. Passwords, OTPs and job photos are never selected.
- Dashboard UI now shows six stat cards, four "recent" cards (workers, employers, jobs, applications) with status badges, loading skeletons, empty states, an error banner with retry, and a Refresh button.

## Files created
- `backend/src/services/adminDashboardService.js`
- `backend/tests/adminDashboard.test.js`
- `TASK-2.1-CHANGELOG.md`

## Files modified
- `backend/src/controllers/adminDashboardController.js` — added `overview` (existing `summary` kept)
- `backend/src/routes/adminDashboardRoutes.js` — added `/overview`, same `authenticateAdmin` + `dashboard.view` guard
- `frontend/src/types/admin.ts` — dashboard overview types
- `frontend/src/services/adminApi.ts` — `adminDashboardApi.overview()`
- `frontend/src/features/admin/AdminDashboard.tsx` — real data UI

## Reused unchanged
Admin authentication (cookies, refresh, CSRF), `RequireAdmin`, `AdminShell`, `AdminSidebar`, `AdminTopNav`, `/admin/dashboard` page, permission catalogue.

## Run & verify
```
cd backend && npm install
MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-test npm test
cd ../frontend && npm install && npm run typecheck && npm run build
```
`tests/adminDashboard.test.js` covers: 401 without a session; zeros on an empty database; real counts incl. active/completed work;
newest-first, capped lists with no leaked secrets/photos; Staff Admin 403 without `dashboard.view` and 200 with it; Worker tokens rejected.
Then run `npm run admin:create`, sign in, and open `/admin/dashboard`.

## Not done (by design)
Users, jobs, applications management, staff admins, audit viewer and all other modules remain for later tasks.

## Follow-up: admin sign-in lockout fixes (requested after Task 2.1)
- `backend/src/services/adminMfaService.js` — `beginMfaSetup` now reuses an unconfirmed pending secret instead of generating a new one on every call, so retrying sign-in or reloading during first-time MFA setup no longer invalidates the entry already in the authenticator app (the cause of repeated wrong codes and account lockout).
- `backend/scripts/unlockAdmin.js` + `npm run admin:unlock` — clears an account lockout (`ADMIN_EMAIL=... npm run admin:unlock` for a specific admin; defaults to the Super Admin). Changes nothing else.
- `backend/tests/admin.integration.test.js` — new test that repeated setup/begin calls (including after a fresh login) return the same secret and that the code still confirms.
- Still unverified by execution (no network here): run the backend tests as described above.
