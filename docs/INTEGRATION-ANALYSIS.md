# Admin Portal — Hybrid Integration Analysis

This document records how the standalone HireMate Super Admin Portal was merged into the original
HireMate application. It is the design record for the integration; the changelog lists the concrete
file changes.

## 1. Result

There is exactly **one application**:

- one Next.js 16 / React 19 frontend (`frontend/`)
- one Express 5 backend (`backend/`)
- one MongoDB database
- one `/admin` namespace in the frontend
- one original Admin authentication and session system

The standalone portal is **not** shipped or run as a second app. Its screens and workflows were
ported into the original frontend, and its data needs were mapped onto the original models and
routes.

## 2. What was preserved from the original project

| Area | Kept as-is |
| --- | --- |
| Worker / Employer flows | All existing pages, APIs, models and JARVIS behaviour |
| Admin auth | `Admin` model, `accountType` (`super_admin` / `staff_admin`), `status`, `permissions`, `tokenVersion`, MFA, recovery codes |
| Session security | HttpOnly cookies, refresh-token rotation, CSRF (`requireAdminCsrf`), session expiry, revocation |
| Abuse controls | Login/MFA lockout, rate limits, activity logging |
| Database | Existing Mongoose models and collections |
| Admin entry | `/admin`, `/admin/login`, `/admin/security`, `RequireAdmin`, `AdminAuthContext` |

No standalone model, auth service, seed file or demo record was imported.

## 3. What was added

### 3.1 Backend portal API

A new, additive surface is mounted at `/api/admin/portal` via `backend/src/routes/adminPortalRoutes.js`.
It uses the original guards (`authenticateAdmin`, `requireAdminPermission`, `requireAdminCsrf`) and
returns portal-friendly envelopes:

- list endpoints: `{ success: true, data: [...], pagination: { page, limit, total, pages, hasNext, hasPrevious } }`
- detail/mutation endpoints: `{ success: true, data: {...} }`

Existing `/api/admin/*` endpoints were left untouched, so the original pages keep working.

### 3.2 Permissions

`ADMIN_PERMISSIONS` was extended with:

`users.manage`, `jobs.manage`, `work.view`, `reports.manage`, `announcements.manage`,
`analytics.view`, `jarvis.view`, `settings.manage`

alongside the existing `dashboard.view`, `admins.manage`, `users.view`, `jobs.view`,
`applications.view`, `audit.view`.

Permissions are enforced **server-side** on every portal route. Hiding a sidebar link is never the
control.

Staff Admin management is stricter than a permission: the portal routes use `requireSuperAdmin`,
so a Staff Admin cannot manage admins even if someone grants `admins.manage`. The Super Admin
account itself cannot be demoted, disabled, deleted, password-reset or session-revoked through the
Staff Admin endpoints.

### 3.3 Portal models (additive only)

- `Report`
- `Announcement`
- `AuditLog`
- `Setting`
- `JarvisEvent`

Existing models were extended only with optional, backward-compatible fields:

- `Worker`: `email`, `city`, `state`, `status`, suspension fields, `completedJobs`
- `Employer`: profile fields, `status`, suspension fields
- `Job`: `moderationStatus` (default `approved`), `moderationReason`, `moderatedBy`, `moderatedAt`
- `Application`: work-lifecycle timestamps, `coverNote`, `workNotes`
- `Notification`: new `announcement` type

Records created before the integration have no new fields; the DTO layer treats them as active /
approved / derived, so nothing needs a migration.

## 4. Data mapping (original → portal)

### 4.1 Applications

| Original `Application.status` | Portal status |
| --- | --- |
| `pending` | `pending` |
| `accepted` | `shortlisted` |
| `confirmed`, `on_the_way`, `arrived`, `completed` | `hired` |
| `declined`, `rejected` | `rejected` |
| `withdrawn`, `cancelled` | `withdrawn` |

Portal filters translate back into the original status arrays, so no data is rewritten.

### 4.2 Work records

Work records are a **read-only projection** of applications — never a second source of truth:

| Application state | Work status |
| --- | --- |
| `confirmed` / `on_the_way` / `arrived` | `active` |
| `completed` | `completed` |
| `cancelled` | `cancelled` |
| everything else | `not_started` |

Timestamps derive from stored fields first, then from the application timeline
(`appliedAt` = `createdAt`, `workStartedAt` from the confirmed event, `workCompletedAt` from
completion, `workCancelledAt` from cancellation).

### 4.3 Jobs

- Lifecycle (`open` / `filled` / `closed`) derives from the original `Job.status`.
- Moderation is a separate dimension stored in `moderationStatus`. Approving or rejecting a job
  never changes its lifecycle.
- Moderation actions require an explicit `confirmation: true`; reject/suspend require a reason of at
  least 5 characters.

### 4.4 Workers and employers

Original profiles are projected into the standalone field names with safe defaults. The only
mutation is suspension / reactivation (`status`, reason, actor, timestamps), which is additive.

## 5. Module status

| Portal module | Route | Source of truth | Notes |
| --- | --- | --- | --- |
| Dashboard | `/admin/dashboard` | live counts + recent records | No fabricated series |
| Workers | `/admin/workers`, `/admin/workers/[id]` | `Worker`, `Application`, `Job` | Suspend/reactivate |
| Employers | `/admin/employers`, `/admin/employers/[id]` | `Employer`, `Job`, `Application` | Suspend/reactivate |
| Jobs | `/admin/jobs`, `/admin/jobs/[id]` | `Job` | Moderation, lifecycle preserved |
| Applications | `/admin/applications`, `/admin/applications/[id]` | `Application` | Read-only lifecycle |
| Work | `/admin/work` | `Application` projection | Read-only |
| Reports | `/admin/reports` | `Report` | Create from real records, status/notes/assign |
| Announcements | `/admin/announcements` | `Announcement` + real `Notification` | Publish creates notifications |
| Analytics | `/admin/analytics` | live aggregates | CSV export; no revenue metric is invented |
| JARVIS | `/admin/jarvis` | `JarvisEvent` | Metadata only, no transcripts |
| Settings | `/admin/settings` | `Setting` | Sensitive changes require typing `CONFIRM` |
| Audit logs | `/admin/audit-logs` | `AuditLog` + admin activity | Filters and detail |
| Staff admins | `/admin/admins` | `Admin` | Super Admin only |
| Account | `/admin/account` | current admin | Profile/password/session |

## 6. Security decisions

- The portal API reuses the original admin auth. No second token format, cookie or login flow.
- Every write route requires CSRF in addition to authentication and permission.
- Sensitive settings (`security`, maintenance mode on, conversation review on) require
  `confirmation: "CONFIRM"`.
- Conversation-content review is rejected by the backend unconditionally. JARVIS telemetry stores
  only language, user type, input mode, intent, success, response time, error code and time — never
  transcripts.
- Password policy is read from runtime settings, but can only become stricter than the original
  defaults (minimum 12 characters). Session length is capped by `ADMIN_SESSION_MAX_SECONDS`.
- CSV exports escape commas, quotes and newlines to prevent spreadsheet injection/breakage.
- Announcements deliver real in-app notifications with a deterministic `dedupeKey`, and never to
  suspended accounts.

## 7. Deliberately not integrated

- Standalone login, JWT, refresh and cookie implementations.
- Standalone Mongoose models and seed/demo data.
- Fake API responses, placeholder buttons and demo financial metrics.
- Conversation transcription / content review (privacy decision).
- Any change to Worker/Employer UI beyond the existing shared components.

## 8. Known limitations

- Tests that need a database are skipped unless `MONGO_TEST_URI` points at a disposable MongoDB.
- JARVIS analytics only contains events recorded after this integration is deployed.
- Revenue is not shown because the original application has no payment ledger; the analytics screen
  states this instead of inventing numbers.
- The original `/admin/security` MFA page and `/admin/login` remain the canonical auth screens and
  were restyled only where the shared shell required it.
