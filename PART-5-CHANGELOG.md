# Part 5 — Admin Settings wired to real behaviour

Before: only the **security** settings changed real behaviour. Now maintenance mode, job categories,
languages and the JARVIS / JARVIS-voice switches do too, with a short-TTL settings cache.
Security settings are untouched (`adminSettingsRuntime.js` and the admin auth files are not changed and
still read the database directly, so they are never served from the new cache).

## 1. Maintenance mode
- `middleware/maintenanceMode.js`, mounted in `routes/index.js`. While `platform.maintenanceMode` is on, every
  non-exempt `/api/*` route answers **503** `{ code: "MAINTENANCE_MODE", maintenance: true, message, maintenanceMessage }`
  (+ `Retry-After`, `no-store`). Blank message → default text.
- **Exempt:** `/api/admin/*` (portal + admin login), `/api/health`, `/api/public/*`.
- New `GET /api/health` → `{ status: "ok" }` (there was no health route before; `GET /` still works).
- If settings cannot be read, the guard lets traffic through (never takes the platform down by mistake).
- Frontend: `MaintenanceGate` shows a full maintenance page (message, "Check again", support email) on all
  non-admin routes; on `/admin/*` it only shows a small "Maintenance mode is ON" pill. The page re-checks every
  20 s and as soon as any API call answers 503 `MAINTENANCE_MODE`.

## 2. Job categories
- `GET /api/public/job-categories` → `{ categories: [{ name, slug }] }` (active only).
- `GET /api/public/settings` → maintenance, platform name/support email, active categories, languages
  (+ `languageCodes`), JARVIS flags. No security / notification / moderation data.
- Post Job form (`PostJobs.tsx`) uses that list. Picking a trade tile suggests a category only when the trade
  or its group names one; otherwise the employer's choice stays.
- Validators: `parseJobInput` / `validateNewJob` take `{ categories }`; category must be an **active** entry
  (name or slug, case-insensitive → saved as the canonical name). Blank stays allowed (field was optional).
  Error: 400 with `field: "category"`.
- `createJob` is the single gate for every creation path (form, JARVIS), so a disabled category can never
  create a new job.
- Existing jobs are not touched. Editing a job may keep its current category even if it is now disabled
  (shown as "X (current)"); changing it to a disabled/unknown one is refused.
- JARVIS (old registry `create_job_post`): a disabled category is refused; a trade that is simply not in the
  list falls back to **Other** (if active) so the assistant keeps working. `skills` is unchanged.

## 3. Languages
- `LanguageContext` now exposes `enabledLanguages` (+ `LANGUAGE_META`). The 5 selectors (Header, WorkerShell,
  EmployerTopNav, WorkerSettings, EmployerProfile) list only enabled languages.
- Setting names map to app codes (English→en, Hindi→hi, Marathi→mr). Enabled names without translations
  (e.g. Tamil) are ignored; if none map, English is kept.
- A user whose saved language was switched off sees the first enabled one; the saved choice is kept and
  comes back if the language is re-enabled.

## 4. JARVIS / voice
- `middleware/featureGuards.js`. `jarvis.enabled = false` → all `/api/assistant/*` answer 503 `JARVIS_DISABLED`.
  `voiceEnabled = false` (or JARVIS off) → `POST /assistant/tts` and `GET /assistant/tts/stream` answer 503
  `JARVIS_VOICE_DISABLED` (checked before authentication).
- Frontend: JARVIS off → no orb/panel, no greeting request, open panel closes. Voice off → no mic, mute,
  hands-free or autoplay controls, no speech/recognition; the text box stays.

## 5. Settings cache
- `services/platformSettings.js`: in-memory, **30 s** TTL (override: `SETTINGS_CACHE_TTL_MS`), concurrent reads
  share one query, frozen result.
- `adminPortalSettingsService.updateSettings` calls `clearSettingsCache()` right after `save()`.
- Database unreachable → last known settings keep applying (short 5 s retry window). No connection yet → defaults
  immediately (no 10 s mongoose buffering).
- Cache is per process: with several server instances the others pick up a change within the TTL.

## Tests
`backend/tests/platformSettings.test.js` — 21 tests, no database needed: maintenance 503 (worker, employer,
assistant) and admin/login/health/public exempt; disabled category blocked (validator, controller, `createJob`,
edit, JARVIS); JARVIS off / voice off; language mapping; cache TTL, clear, save-clears-cache, DB-down fallback.
Run here: full backend suite 207 pass, 109 skipped (they need `MONGO_TEST_URI`), 2 fail — `ttsService`
(needs internet) and `conversationalEngine`; both fail identically on the original code. Frontend: `tsc --noEmit`
clean, `next build` OK, existing frontend tests pass. Not run here: the Mongo-backed suites.

## Files
New (backend): `src/services/platformSettings.js`, `src/middleware/maintenanceMode.js`,
`src/middleware/featureGuards.js`, `src/controllers/publicController.js`, `src/routes/publicRoutes.js`,
`src/utils/jobCategories.js`, `tests/platformSettings.test.js`.
Changed (backend): `src/routes/index.js`, `src/routes/assistantRoutes.js`, `src/controllers/jobController.js`,
`src/validators/jobValidators.js`, `src/services/jobService.js`, `src/services/employerJobService.js`,
`src/services/toolRegistry.js`, `src/services/assistant/toolRegistry.js`, `src/services/adminPortalSettingsService.js`.
New (frontend): `src/services/publicSettings.ts`, `src/context/PlatformSettingsContext.tsx`,
`src/lib/platformEvents.ts`, `src/components/platform/MaintenanceGate.tsx`.
Changed (frontend): `src/app/providers.tsx`, `src/services/api.ts`, `src/context/LanguageContext.tsx`,
`src/context/AssistantContext.tsx`, `src/components/assistant/{HireMateAssistant,AssistantHUD}.tsx`,
`src/components/layout/{Header,WorkerShell,EmployerTopNav}.tsx`, `src/features/worker/WorkerSettings.tsx`,
`src/features/employer/{PostJobs,EmployerProfile}.tsx`.

## Known gaps (left for later, nothing of Part 6 started)
- Still not wired: `notifications.*`, `moderation.*`, `platform.timezone`, `jarvis.languages`,
  `jarvis.analyticsRetentionDays`.
- Maintenance covers HTTP APIs only; the live-tracking socket is not blocked.
- Browse/filter screens that show categories were not changed; they still read each job's stored category.
