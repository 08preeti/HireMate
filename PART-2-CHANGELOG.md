# Part 2 — Job moderation in the public flow

Built on top of Part 1 (the uploaded zip did not contain Part 1, so Part 1 was re-applied first). Job
lifecycle (open / filled / closed / completed) is untouched everywhere.

## Rule

A job is **public** when `moderationStatus` is `approved` **or the field is missing/null** (old jobs).
`pending`, `rejected`, `suspended` and any unknown value are hidden (`utils/jobModeration.js`).

## 1. Public flow only shows / accepts approved jobs

- `jobService`: public list and public detail. A hidden job is a **404** for visitors, other workers and
  other employers. Still visible to its owning employer, and to a worker who already has an application
  on it (so "My applications" keeps working). The admin's moderation notes are removed from every public
  response; only the owner gets them. Photos of rejected/suspended jobs return 404 (pending jobs still
  serve photos: the owner's dashboard loads them with a plain `<img>` that cannot send a token).
- `workerService`: nearby jobs filtered; quick-accept blocked.
- Apply flow: `assertJobOpen` (used by both apply paths) now checks moderation first and returns
  **409 `JOB_NOT_AVAILABLE`**. Employers also cannot *accept* an application on a hidden job.
- Also filtered (same leak otherwise): AI suggestions, daily briefing, assistant `search_jobs` /
  `apply_for_job`. Assistant `get_job_details` goes through `getPublicJob`.
- `employerJobService` is the **owner's** view, so it intentionally still lists the employer's own
  pending/rejected/suspended jobs (otherwise they could never see the reason). It now returns
  `moderationStatus` + `moderationReason` (reason only when not approved) and summary counts
  `pendingReviewJobs / rejectedJobs / suspendedJobs`. Open-vacancy totals count visible jobs only.

## 2. Employer sees the decision and is notified

- Employer dashboard (My Jobs card and job details): banner with status and the admin's reason, in
  English / Hindi / Marathi.
- In-app notification `job_moderated` on reject, suspend, and on approve/restore of a hidden job
  ("Your job is live"). Localized from structured `meta`, so the reason is kept in all languages.

## 3. `moderation.autoApproveJobs`

`createJob` reads the setting. **true / no settings document** = approved as before (workers notified).
**false** = job is created `pending`, no worker notifications, shown in the admin pending queue; matching
workers are notified when an admin approves it. If the setting cannot be read, posting fails rather than
publishing an unreviewed job. A client cannot send `moderationStatus` in the request body. PostJobs
shows "sent for review" when pending.

## 4. Workers who already applied (decision)

When a job becomes **rejected or suspended** (`services/jobModerationEffects.js`):

| Application status | What happens | Worker notified |
|---|---|---|
| pending | → `declined` | yes |
| accepted (offer not yet confirmed) | → `cancelled`, reserved vacancy released | yes |
| confirmed / on_the_way / arrived | **left as is** | yes ("not cancelled automatically, check with the employer / support") |
| completed | left as is (history, ratings) | no |

Why: pending and unconfirmed offers have no commitment, and leaving them would let an employer confirm
someone on a hidden job. A worker who is already committed (maybe travelling) must not lose a booking
silently; they are warned and can use the existing cancel flow. Nothing is revived if the job is
approved again; workers apply again. Workers never receive the admin's reason. Timeline entries use a new
actor `admin` (note: "Job removed by HireMate moderation"). Re-moderating does not duplicate anything.
The admin response and audit log include the counts.

## 5. Admin Jobs page

Tabs All / **Pending (n)** / Approved / Rejected / Suspended with whole-platform counts (a job with no
status counts as approved), and a "n jobs waiting for review" shortcut. The moderate dialog explains
what happens to workers' applications.

**Bug fixed on the way:** `adminPortalJobService.listJobs` used `cleanText` without importing it, so the
admin Jobs list failed with a `ReferenceError` on every call.

## Changed / new files (31)

Backend: `utils/jobModeration.js` (new), `services/jobModerationPolicy.js` (new),
`services/jobModerationEffects.js` (new), `jobService`, `workerService`, `applicationService`,
`vacancyService`, `employerJobService`, `notificationService`, `adminPortalJobService`, `toolRegistry`,
`aiService`, `briefingService`, `controllers/adminPortalController`, `models/Notification` (new types +
optional `meta`), `models/Application` (timeline actor `admin`), `tests/jobModeration.test.js` (new).
Frontend: `JobModerationBanner.tsx` (new), `MyJobs`, `EmployerJobDetails`, `PostJobs`, `AdminJobs`,
`NotificationItem`, `i18n/notifications.ts`, `i18n/employerText.tsx`, `lib/notificationTargets.ts`,
`services/adminPortalApi.ts`, `types/{adminPortal,domain,notifications}.ts`,
`tests/jobModerationNotifications.test.mjs` (new).

## Tests

- `backend/tests/jobModeration.test.js`: 30 tests — rejected/suspended/pending jobs absent from the public
  list, nearby list and detail; apply and quick-accept fail with `JOB_NOT_AVAILABLE`; legacy jobs still
  work; autoApprove off → pending (not in public list, in admin pending queue, no worker scan) and
  on/missing → approved; client cannot self-approve; employer notified with reason; every worker outcome
  in the table above; no reason leaks to workers; re-approve restores applying; employer dashboard data.
  They run the real services with an in-memory model store, and `sift` (Mongoose's own matcher)
  evaluates the real filters. Breaking the public filter fails 8 tests; ignoring the setting fails 3.
- Backend suite: 345 tests (was 315), 234 pass; the only 2 failures (`conversationalEngine`,
  `ttsService`) fail identically on the original zip. Frontend: 17/17, `tsc --noEmit` clean.

## Known limits / not verified

- No MongoDB in the build sandbox: nothing ran against a real database, and the UI was not opened in a
  browser. Please try once: turn autoApprove off, post a job, approve/reject it, and watch an employer, a
  worker with an application, and the admin Jobs page.
- Application-ending runs after the decision is saved, one application at a time (inside the existing
  `runAtomic` for offers). If it fails half-way it is logged and the job stays hidden; employers still
  cannot accept on it.
- A worker whose apply request lands in the same instant an admin rejects the job could still create
  one pending application; it is blocked from acceptance and can be cleared by moderating again.
- There is no "resubmit for review" flow; an admin can approve a rejected job from the Jobs page.
