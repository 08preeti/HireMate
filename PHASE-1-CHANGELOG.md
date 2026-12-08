# HireMate Super Admin Portal — Phase 1 Changelog

Foundation, database architecture and secure authentication for the Super Admin portal.

> **Verification status — please read.** This build was written in an environment with no network access, so
> `npm install`, the existing test suites, `tsc` and `next build` could **not** be run. What *was* verified:
> every backend `.js` file passes `node --check`; every new/edited frontend `.ts/.tsx` file parses cleanly;
> the TOTP implementation matches the RFC 6238 test vectors and AES-GCM secret encryption round-trips and rejects tampering.
> Everything else (the tests below, typecheck, build) must be run by you — commands are in "Run & verify".

## Features implemented
- **Admin accounts** (`Admin` model): name, email, bcrypt password hash, `accountType` (`super_admin` | `staff_admin`), `status` (`active` | `disabled`), permissions, MFA config, recovery-code hashes, `tokenVersion`, `createdBy`, `lastLoginAt`.
- **Exactly one Super Admin**, enforced by a unique **partial index** (`one_super_admin_only`) plus race-safe creation logic (index check → existence check → insert, E11000 mapped to a clear 409). `accountType` is immutable.
- **Separate admin authentication** under `/api/admin/auth/*`: login, mandatory MFA for Super Admin (setup + verify), recovery codes (10, one-time, regenerable), logout, refresh-token rotation with reuse detection, session list / revoke one / revoke others / revoke all, login activity log, account lockout, rate limiting, account-status and token-version validation.
- **Secure provisioning script** `backend/scripts/createSuperAdmin.js` (`npm run admin:create`). No public registration route exists.
- **Admin frontend**: `/admin/login` (password → MFA / first-time MFA enrolment → recovery-code hand-off), `/admin/dashboard`, `/admin/security` (sessions, activity, regenerate recovery codes), `AdminAuthContext`, admin API client, admin types, route protection, `AdminShell` / `AdminSidebar` / `AdminTopNav`.
- Initial dashboard shell with read-only platform totals (`GET /api/admin/dashboard/summary`, gated by the `dashboard.view` permission).

## Files created
Backend
- `src/constants/adminRoles.js`
- `src/models/Admin.js`, `AdminSession.js`, `AdminLoginActivity.js`
- `src/utils/adminCrypto.js` (hashing, AES-256-GCM, base32, TOTP, recovery codes), `adminToken.js`
- `src/validators/adminAuthValidators.js`
- `src/services/adminAuthService.js`, `adminMfaService.js`, `adminSessionService.js`, `adminActivityService.js`, `adminProvisioningService.js`
- `src/middleware/adminAuth.js` (`authenticateAdmin`, `requireAdminPermission`, CSRF guards), `adminRateLimiter.js`
- `src/controllers/adminAuthController.js`, `adminDashboardController.js`
- `src/routes/adminRoutes.js`, `adminAuthRoutes.js`, `adminDashboardRoutes.js`
- `scripts/createSuperAdmin.js`
- `tests/admin.unit.test.js`, `tests/admin.integration.test.js`

Frontend
- `src/types/admin.ts`, `src/services/adminApi.ts`, `src/context/AdminAuthContext.tsx`
- `src/components/admin/{AdminShell,AdminSidebar,AdminTopNav,RequireAdmin}.tsx`
- `src/features/admin/{AdminLogin,AdminDashboard,AdminSecurity}.tsx`, `adminFormat.ts`
- `src/app/(admin)/admin/{layout,page}.tsx` and `login/`, `dashboard/`, `security/` `page.tsx`

Docs: `PHASE-1-CHANGELOG.md`, `NEXT-PHASE.md`

## Files modified (minimal, additive)
- `backend/src/config/env.js` — new `env.admin` block (admin secret, issuer, audience, TTLs, cookie options).
- `backend/src/app.js` — CORS split: **unchanged** behaviour for the public API; credentialed CORS only for `/api/admin/*`.
- `backend/src/routes/index.js` — mounts `/admin`.
- `backend/package.json` — adds the `admin:create` script (no new dependencies; lockfiles untouched).
- `backend/.env.example` — admin variables (placeholders only).
- `frontend/src/components/layout/AppShell.tsx` — `/admin` treated as a "bare" path (no Worker/Employer header, nav or shell).
- `frontend/src/components/ui/InstallPrompt.tsx` — hidden on `/admin`.

Not modified: Worker/Employer auth, `authenticate`, `requireRole`, models, jobs, applications, work tracking, notifications, JARVIS, voice features, existing APIs.
The stray `frontend/.evv` file (a mistyped env file) is intentionally left out of the ZIP.

## Database changes
New collections (existing collections and records untouched; nothing is reset or deleted):
- `admins` — indexes: `admin_email_unique` (unique email), **`one_super_admin_only`** (unique partial index on `accountType` where `accountType = "super_admin"`).
- `adminsessions` — index on `admin`; TTL index on `expiresAt` (documents removed 30 days after expiry).
- `adminloginactivities` — index on `(admin, createdAt)`; TTL 180 days.

Indexes are created automatically by Mongoose (`autoIndex`) on start; the provisioning script also awaits `Admin.init()` and refuses to run if the single-Super-Admin index is missing.

## APIs created (all under `/api/admin`)
| Method | Path | Auth |
|---|---|---|
| POST | `/auth/login` | – (rate limited) |
| POST | `/auth/mfa/verify` | challenge token |
| POST | `/auth/mfa/setup/begin`, `/auth/mfa/setup/confirm` | challenge token **or** session + CSRF |
| POST | `/auth/refresh` | refresh cookie |
| POST | `/auth/logout` | refresh cookie |
| GET | `/auth/me`, `/auth/sessions`, `/auth/activity` | session |
| POST | `/auth/sessions/:id/revoke`, `/auth/sessions/revoke-others`, `/auth/sessions/revoke-all` | session + CSRF |
| POST | `/auth/mfa/recovery-codes/regenerate` | session + CSRF + current TOTP |
| GET | `/dashboard/summary` | session + `dashboard.view` |

## Security implementation
- **Isolation:** separate `ADMIN_JWT_SECRET` (≥32 chars, must differ from `JWT_SECRET`, otherwise the admin API switches itself off with 503), separate issuer/audience, HS256 only, `use` claim distinguishes access tokens from MFA challenges. Worker/Employer tokens are rejected as admin tokens and vice-versa. Admin data lives in its own collections.
- **Tokens:** 10-minute access JWT in an `HttpOnly` cookie (path `/api/admin`); refresh token in an `HttpOnly` cookie (path `/api/admin/auth`); **nothing in localStorage/sessionStorage**. `Secure` in production; `SameSite=Lax` locally, `None` in production by default (configurable via `ADMIN_COOKIE_SAMESITE`).
- **Refresh rotation:** each refresh issues a new token and atomically invalidates the old one. Only SHA-256 hashes are stored. Reusing a rotated token (outside a 10 s multi-tab grace window) revokes the session. Sliding 7-day expiry with a 14-day absolute cap.
- **Every request** re-validates: session not revoked/expired, `tokenVersion` match, account `active`.
- **CSRF (3 layers):** allowed-`Origin` check, mandatory `X-Requested-With: hiremate-admin` header (forces a CORS preflight cross-origin), and a per-session CSRF token (hash stored server-side, re-issued on each rotation) on every authenticated state-changing call.
- **Passwords:** bcryptjs (cost 12), strong-password policy for the Super Admin, constant-time dummy compare for unknown emails, generic "Invalid email or password".
- **Brute force:** per-IP rate limiting (failed attempts only) + per-account lockout (5 failures → 15 min) shared across password and MFA failures.
- **MFA:** RFC 6238 TOTP (SHA-1, 6 digits, ±1 step), secret encrypted at rest (AES-256-GCM), replay protection via last-used step (atomic), 10 one-time recovery codes stored as bcrypt hashes (consumed atomically).
- **Audit:** `AdminLoginActivity` records sign-ins, failures, lockouts, MFA events, recovery-code use, revocations, token reuse.
- Responses carry `Cache-Control: no-store`; admin pages are `noindex`.

## Tests
Files: `backend/tests/admin.unit.test.js` (no database) and `backend/tests/admin.integration.test.js` (needs `MONGO_TEST_URI`, like the existing integration tests).
Coverage: RFC TOTP vectors, replay, secret encryption, recovery codes, token isolation (Worker/Employer ↔ Admin, wrong secret/issuer/audience/alg/expiry, challenge-vs-access), validators, permissions, CSRF/origin guard, rate limiter, single Super Admin (index + 6-way race + staff cannot be promoted), invalid credentials, mandatory MFA, wrong/replayed codes, recovery codes (once only, regenerate), lockout, cookie flags, CSRF enforcement, CORS, refresh rotation, reuse revocation, session expiry, access-token expiry, logout, session list/revoke/revoke-others/revoke-all, cross-admin revocation blocked, login activity, disabled admin, Worker/Employer tokens blocked from every admin endpoint, admin tokens blocked from Worker/Employer APIs, permission gating, no public registration.

**Results: NOT RUN in the build environment (no network → dependencies could not be installed).** Run them as below and report any failure.

## Run & verify
```bash
# 1. backend
cd backend
cp .env.example .env            # then fill in real values, incl. ADMIN_JWT_SECRET (32+ chars, different from JWT_SECRET)
npm install
npm test                                           # existing tests + admin unit tests
MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-admin-test npm test   # also runs the admin integration tests (disposable DB!)
npm run admin:create                               # one-time: creates THE Super Admin (prompts for password, never echoed)
npm run dev

# 2. frontend
cd ../frontend
npm install
npx tsc --noEmit
npm run build
npm run dev                                        # open http://localhost:3000/admin/login
```
First sign-in: enter email + password → add the shown setup key to an authenticator app → enter the 6-digit code → **save the 10 recovery codes** → dashboard.
For a cross-site production deploy set `ADMIN_COOKIE_SAMESITE=none`, `CORS_ORIGINS` to the exact frontend origin(s), and serve both over HTTPS.

## Known limitations
- The MFA setup screen shows the setup key / `otpauth://` link, not a QR code (adding a QR library needs a lockfile update). Planned for Phase 2.
- Deleting/disabling admins and creating Staff Admins are Phase 2 (the model, permissions and `requireAdminPermission` are ready).
