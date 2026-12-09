# HireMate

HireMate is a Worker + Employer job platform with a built-in JARVIS assistant and a Super Admin
Portal. This package is the unified application: one Next.js frontend, one Express backend, one
MongoDB database.

## Quick start

Frontend:
```bash
cd frontend
npm install
npm run dev
```

Backend:
```bash
cd backend
npm install
npm run dev
```

Configure environment variables using the existing `.env.example` files. Admin sign-in lives at
`/admin/login`; the first Super Admin is created once with `cd backend && npm run admin:create`.

Full instructions: [`SETUP.md`](SETUP.md).

## Documentation

- [`SETUP.md`](SETUP.md) — local setup, environment variables, admin provisioning, tests, production notes.
- [`INTEGRATION-CHANGELOG.md`](INTEGRATION-CHANGELOG.md) — everything added or changed by the Admin Portal integration.
- [`PART-8-CHANGELOG.md`](PART-8-CHANGELOG.md) — admin extras: sidebar badges, CSV export, bulk actions, appeals, Super Admin recovery.
- [`docs/INTEGRATION-ANALYSIS.md`](docs/INTEGRATION-ANALYSIS.md) — architecture, data mapping, permissions and security decisions.

The existing language selector and the English, Hindi and Marathi labels for worker job titles, skills,
payment methods and job categories are preserved. They live in `frontend/src/i18n/` (`translations.ts`,
`jobLabels.ts`, `locationLabels.ts`, `notifications.ts`).
