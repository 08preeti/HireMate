# What Phase 2 needs to continue

## Ready to build on
- `Admin` model with `accountType`, `status`, `permissions`, `createdBy`, `tokenVersion`; the single-Super-Admin DB index.
- `authenticateAdmin` + `requireAdminPermission(...perms)` + `requireAdminCsrf` (backend/src/middleware/adminAuth.js).
- Permission catalogue in `backend/src/constants/adminRoles.js` (add new strings there).
- `revokeAllSessions(adminId)` (bumps `tokenVersion`) — call it when disabling an admin, changing permissions or resetting a password.
- `AdminShell` / `AdminSidebar` (add nav entries in `NAV`), `adminApi.ts` (auto-refresh + CSRF built in), `RequireAdmin`.
- `AdminLoginActivity` + `logAdminActivity` for audit entries.

## Before starting Phase 2
1. Run the Phase 1 test commands from `PHASE-1-CHANGELOG.md` and fix anything that fails (they could not be run when this phase was written).
2. Run `npm run admin:create` once, sign in, set up MFA, confirm `/admin/dashboard` loads.

## Suggested Phase 2 scope (confirm with your Phase 2 prompt)
- Staff Admin lifecycle (Super Admin only): create, set permissions, disable/enable, reset password, force MFA enrolment, revoke sessions. Enforce: staff can never create/modify a Super Admin; Super Admin cannot be disabled or deleted via API.
- Password change flow for admins (+ `revokeAllSessions`) and a password-reset path that does not rely on public registration.
- Admin audit log viewer (`audit.view`), extending `AdminLoginActivity` or a new `AdminAuditLog` for admin actions.
- Worker / Employer / Job / Application management modules (read first, then moderation actions) under `/api/admin/...` with per-module permissions.
- QR code for MFA enrolment (add a QR library; update lockfiles).
- Optional hardening: IP allow-list for admin, per-admin concurrent-session limit, email alerts on new sign-in.
