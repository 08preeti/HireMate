# HireMate — Integration Setup

This package is the original HireMate application with the Super Admin Portal integrated. It is a
single project: one Next.js frontend, one Express backend, one MongoDB database.

- Worker + Employer app: `/`, `/worker-*`, `/employer-*`, etc.
- Admin portal: `/admin` (redirects to `/admin/dashboard`)
- Admin API: `/api/admin` (original) and `/api/admin/portal` (new portal layer)

## Requirements

- Node.js 24.x recommended for the frontend (`frontend/package.json` declares `24.x`).
- Node.js 20+ for the backend.
- MongoDB 6/7/8 (local or Atlas).
- No new third-party services are required. AI/JARVIS and TTS features remain optional and use the
  existing configuration.

## 1. Backend

```bash
cd backend
npm install
```

Create `backend/.env` from `backend/.env.example`. At minimum:

```env
MONGODB_URI=mongodb://localhost:27017/hiremate
JWT_SECRET=<long random string>
ADMIN_JWT_SECRET=<different long random string, 32+ chars>
ADMIN_MFA_ENCRYPTION_KEY=<another long random string>
PORT=5000
NODE_ENV=development
FRONTEND_URL=http://localhost:3000
```

Required for the Admin API:

- `ADMIN_JWT_SECRET` must be at least 32 characters and different from `JWT_SECRET`.
- `ADMIN_MFA_ENCRYPTION_KEY` is recommended; without it a key is derived from `ADMIN_JWT_SECRET`.
- In production `FRONTEND_URL` is required (comma-separated allowed origins).

Generate secrets:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Start the API:

```bash
npm run dev
```

## 2. Create the Super Admin

The portal uses the original Admin auth system. Provision the single Super Admin once:

```bash
cd backend
npm run admin:create
```

You will be prompted for name, email and a strong password. Alternatively set
`SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` in the environment for the
one-time run. Remove `SUPER_ADMIN_PASSWORD` afterwards.

Password policy: 12+ characters by default (configurable upward in Admin → Settings), upper-case,
lower-case, a number and a symbol, max 72 bytes, and it must not contain the email name.

The Super Admin must enrol MFA on first sign-in. If MFA is lost, use the existing recovery codes.
Locked out after failed attempts: `npm run admin:unlock`. Forgot the password: `npm run admin:recover`
prints a single-use token and the Super Admin finishes at `/admin/recover` (MFA stays enforced, every
session is signed out; see `PART-8-CHANGELOG.md`).

## 3. Frontend

```bash
cd frontend
npm install
```

Create `frontend/.env.local` (or set the variable in your host):

```env
NEXT_PUBLIC_API_URL=http://localhost:5000
```

Start:

```bash
npm run dev
```

Open `http://localhost:3000/admin/login`.

## 4. Portal modules

| Module | URL | Permission |
| --- | --- | --- |
| Dashboard | `/admin/dashboard` | `dashboard.view` |
| Workers | `/admin/workers` | `users.view` / `users.manage` |
| Employers | `/admin/employers` | `users.view` / `users.manage` |
| Jobs | `/admin/jobs` | `jobs.view` / `jobs.manage` |
| Applications | `/admin/applications` | `applications.view` |
| Work | `/admin/work` | `work.view` |
| Reports | `/admin/reports` | `reports.manage` |
| Announcements | `/admin/announcements` | `announcements.manage` |
| Analytics | `/admin/analytics` | `analytics.view` |
| JARVIS | `/admin/jarvis` | `jarvis.view` |
| Settings | `/admin/settings` | `settings.manage` |
| Audit logs | `/admin/audit-logs` | `audit.view` |
| Staff admins | `/admin/admins` | Super Admin only |
| Account | `/admin/account` | any signed-in admin |

Staff Admin management is restricted to the Super Admin account, not to a grantable permission.

## 5. Tests and checks

Backend:

```bash
cd backend
npm run check
npm test
```

`npm test` runs unit tests without a database. Database-backed suites are skipped unless you point
them at a disposable database:

```bash
MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-test npm test
```

(PowerShell: `$env:MONGO_TEST_URI="mongodb://127.0.0.1:27017/hiremate-test"; npm test`.)

Frontend:

```bash
cd frontend
npm run typecheck
NEXT_PUBLIC_API_URL=http://localhost:5000 npm run build
```

(PowerShell: `$env:NEXT_PUBLIC_API_URL="http://localhost:5000"; npm run build`.)

## 6. Troubleshooting

### Hydration mismatch / stale page in development

If you previously ran the production server (`npm run build && npm start`) on the same origin, its
service worker may still control `localhost` and serve an old page. The dev build now unregisters
any existing worker on startup, but the page already loaded in the browser may still be stale. Do a
one-time cleanup:

```js
// DevTools console
navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
caches.keys().then((ks) => ks.forEach((k) => caches.delete(k)));
location.reload();
```

Then hard-reload (`Ctrl+Shift+R`). Never run `next start` and `next dev` on the same port/origin if
you can avoid it.

### "Banner not shown: beforeinstallpromptevent.preventDefault() called"

This is a Chrome informational message, not an error. HireMate calls `preventDefault()` so it can
show its own install banner after three seconds instead of the browser's default mini-infobar. It
has no effect on the app.

## 7. Production notes

- Serve the frontend over HTTPS and set `NEXT_PUBLIC_API_URL` to the public API origin.
- Set `FRONTEND_URL` to the exact frontend origin(s). The backend refuses to start in production
  without it.
- Keep `ADMIN_JWT_SECRET` and `ADMIN_MFA_ENCRYPTION_KEY` stable across restarts (rotating them signs
  every admin out and invalidates encrypted TOTP secrets).
- Admin cookies are HttpOnly and `SameSite=None; Secure` by default in production because the
  frontend and API are usually on different sites. Use `ADMIN_COOKIE_SAMESITE=strict` if they share
  a site.
- Do not commit `.env` files. This package ships only `.env.example`.
- Back up MongoDB before the first deployment. The new fields are additive and no migration is
  required; existing records are treated as active/approved/derived.

## 8. Package contents

Included: source, tests, documentation, `.env.example` files, lockfiles.

Excluded from the integration ZIP: `node_modules/`, `.next/`, `dist/`, caches, temporary files, real
`.env` files, and the standalone portal reference project.

See `docs/INTEGRATION-ANALYSIS.md` for the architecture and mapping decisions and
`INTEGRATION-CHANGELOG.md` for the full list of changes.
