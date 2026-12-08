# Part 1 — Enforce account suspension in the real flow

Scope: Worker and Employer suspension only. Admin auth/session code and all other Worker/Employer
behaviour are untouched.

## Backend

- **New `src/utils/accountStatus.js`** — `isAccountBlocked`, `assertAccountActive`, `accountSuspendedError`.
  A record is blocked when `status` is set and is not `active` (so `suspended`, `disabled`, or any future
  value). Old records with no `status` (undefined / null / "") are **active**.
- **`middleware/authenticate.js`** — `resolveIdentity` checks Worker and Employer status on every request.
  Blocked accounts get **403**:
  `{ message, code: "ACCOUNT_SUSPENDED", role, reason, suspendedAt }`. Invalid token / unknown account
  keep the old 401 responses.
- **`services/employerAuthService.js`** — `loginEmployer` blocks suspended accounts with the same 403.
  The check runs **after** the password check, so a wrong password still returns the plain 401.
- **`services/workerAuthService.js`** — `verifyWorkerOtp` and `registerWorker` block suspended workers
  after the OTP is proven, and clear the used OTP. `sendWorkerOtp` is deliberately unchanged: it answers
  the same for every number, so nobody can look up a stranger's suspension status or reason by typing
  their phone number.
- **`services/trackingSocket.js`** — `tracking:follow` re-checks the account, so a socket opened before a
  suspension stops working and is disconnected (ack code `ACCOUNT_SUSPENDED`).

## Immediate effect of an admin suspend (confirmed)

`authenticate` loads the Worker/Employer from the database on every request, and
`suspendWorker` / `suspendEmployer` write `status: "suspended"` to that same record. So the very next
request with the old token returns 403 — no token revocation needed. `reactivate*` sets
`status: "active"` and the same token works again. Both directions are covered by tests.

**Known gap (not changed):** a notification SSE stream (`/api/notifications/stream`) that is already open
keeps running until it ends (max 30 min) or reconnects; the reconnect gets 403. It only carries the
user's own notifications.

## Frontend

- **New `lib/suspension.ts`** — detects the 403 code, keeps the notice (survives a reload), tells
  listeners whether to log out.
- **New `components/ui/SuspensionNotice.tsx`** (mounted in `app/providers.tsx`) — dialog in **English,
  Hindi and Marathi** following the selected language, showing the admin's reason (shown as written,
  not translated). OK sends the user to their login screen.
- **`services/api.ts`** — on 403 `ACCOUNT_SUSPENDED` publishes the notice; `ApiError` now has `code` and
  `reason`. **`context/AuthContext.tsx`** logs the user out when it was a signed-in request (a blocked
  login attempt does not touch any other session).
- **`services/notificationStream.ts`** — 403 on the stream shows the same notice.
- **`features/auth/WorkerLogin.tsx`, `EmployerLogin.tsx`** — no duplicate English error when the dialog
  is shown. **`types/api.ts`** — `code`, `reason`, `role` on `ApiErrorBody`.

## Tests

- **`backend/tests/accountSuspension.test.js`** (18 tests, run in `npm test`, no database needed — only
  the Mongoose query methods are replaced by an in-memory store): suspended worker login blocked
  (verify + register), suspended employer login blocked, suspended employer/worker API blocked, same
  token blocked right after suspend and working again after reactivate, new login works after
  reactivate, legacy records without `status` still work, wrong OTP / wrong password do not leak the
  suspension, `send-otp` identical for suspended and active numbers.
- **`frontend/tests/suspension.test.mjs`** (4 tests).
- Results: backend 315 tests (was 297), +18 all pass; the 2 failures
  (`conversationalEngine`, `ttsService`) fail identically on the original zip (they need network).
  Frontend `node --test` 13/13, `tsc --noEmit` clean. Reverting the helper makes 11 of the 18 new
  tests fail, so they do test the fix.

## Not verified here

No MongoDB could be started in the build sandbox, so nothing ran against a real database and the UI was
not opened in a browser. Please try once: suspend a worker and an employer from the admin portal and
watch their open tab.
