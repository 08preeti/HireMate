# Part 6 — Background Jobs

Scope: a small scheduler, automatic publishing of due scheduled announcements, and retention
cleanup for `JarvisEvent`. No new dependency (plain `setInterval`). Part 7 not started.

## What changed

### 1. Scheduler (`src/services/scheduler.js`, new)
- `createScheduler({ jobs, lock, ... })` runs each job on `setInterval` (timers are `unref`'d) plus one
  first run shortly after boot (5 s).
- **Multi-instance safe:** before a job runs, the instance takes a lease in the new `JobLock`
  collection with one atomic `findOneAndUpdate` upsert (unique `name`). Another instance either matches
  nothing and hits the unique index (E11000) → "locked", or finds a live lease → skipped. Leases carry a
  TTL, so a crashed instance never blocks a job for long. Only the lease owner can release it.
- **Never crashes the server:** `runJob` catches everything, logs `[scheduler] <job> failed: …`, stores
  `lastError` on the lock row, releases the lease, and tries again next tick. The same job cannot
  overlap with itself inside one process.
- `stop()` clears timers and waits for jobs already running.
- Jobs: `announcements.publish-due` (every 60 s) and `jarvis.purge-expired-events` (every 6 h).
- `isSchedulerDisabled()` / `startScheduler()` return nothing when `NODE_ENV=test`, when the test
  runner is active (`NODE_TEST_CONTEXT`), or when `SCHEDULER_ENABLED=false`.

### 2. Due announcements publish by themselves
`processDueAnnouncements()` (already existed, but only ran when an admin opened the list) is now
atomic and exported for the scheduler.
- Each due `scheduled` announcement is **claimed** with `findOneAndUpdate` (`publishClaim.by/at`), so
  with several instances each announcement goes to exactly one. A claim older than 10 minutes is treated
  as abandoned and retaken (notifications are deduplicated by `dedupeKey`, so a retry cannot double-notify).
- The final state change (`published`, `publishedAt`, `delivery`) only applies if the caller still holds
  the claim and the announcement is still `scheduled`, so an announcement archived in the meantime is
  not resurrected.
- Writes an `announcement.published` audit row as `System` with `details.auto = true`.
- `listAnnouncements` still calls it as a harmless catch-up; a failure there no longer breaks the list.

### 3. JARVIS telemetry retention (`src/services/telemetryRetentionService.js`, new)
- Deletes `JarvisEvent` rows with `occurredAt` older than `Setting.jarvis.analyticsRetentionDays`
  (valid range 30–730, falls back to 90 if the setting is missing or invalid), in batches of 5 000.
- A cleanup job was used instead of a TTL index because a TTL is fixed when the index is built and could
  not follow a setting that admins change at runtime.

### 4. Wiring
- `server.js`: `startScheduler()` after the DB connects; on SIGTERM/SIGINT the scheduler is stopped (and
  in-flight jobs awaited) before the Mongo connection closes.
- `src/config/env.js`: `env.scheduler` (`SCHEDULER_ENABLED`, `SCHEDULER_ANNOUNCEMENT_INTERVAL_MS`,
  `SCHEDULER_CLEANUP_INTERVAL_MS`). `.env.example` documents them.

## Files

New
- `backend/src/models/JobLock.js`
- `backend/src/services/scheduler.js`
- `backend/src/services/telemetryRetentionService.js`
- `backend/tests/backgroundJobs.test.js`
- `backend/tests/backgroundJobs.integration.test.js`

Changed
- `backend/server.js`
- `backend/src/config/env.js`
- `backend/src/models/Announcement.js` (`publishClaim` field, `{ status, scheduledAt }` index)
- `backend/src/services/adminPortalAnnouncementService.js`
- `backend/.env.example`

No migration needed: new fields are optional, indexes build automatically.

## Tests (15 new)

`backgroundJobs.test.js` (no database): scheduler is off under tests; a failing job is logged, does not
throw, releases its lock; job skipped when the lock is held; no overlap in one process; timer runs and
`stop()` halts.

`backgroundJobs.integration.test.js` (needs `MONGO_TEST_URI`, like the other integration tests):
- due announcement is published, delivered to workers and employers, audited as `System`; future and
  draft ones untouched
- second run does not publish or notify twice
- three instances running at once publish each announcement exactly once
- live claim is respected, stale claim is retaken; archived announcement is not resurrected
- old `JarvisEvent` rows deleted per setting, newer kept; follows a changed setting; default 90 days;
  deletes across multiple batches
- lock: exactly one of five concurrent acquirers wins; non-owner cannot release; frees on release and expiry
- two scheduler instances over the real DB lock run both jobs end to end

Results: 15/15 new tests pass against MongoDB 8. Full suite 291/297; the 6 failures
(`conversationalEngine`, `integrity.integration`, `location.integration`, job-match alerts, TTS,
reviews) fail identically on the untouched original zip (282 tests, same 6), so they are not caused by
this change. `npm run check` passes. `server.js` was also booted for real: a due announcement was
published, an old event deleted, and SIGTERM shut down cleanly.

## Notes
- Manual "Publish now" from the admin UI is unchanged. If an admin publishes at the exact moment the
  scheduler claims the same announcement, notifications still cannot duplicate (`dedupeKey`), but the
  audit log could show two publish rows.
- With `autoIndex` turned off in production, make sure the `JobLock.name` unique index exists.
