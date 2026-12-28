// Part 5 — Admin Settings wired to real behaviour: maintenance mode, job categories, JARVIS flags,
// settings cache. These tests need no database: Setting reads are stubbed or primed.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://localhost/unused";
process.env.JWT_SECRET = "worker-employer-secret-for-tests-0123456789";
process.env.ADMIN_JWT_SECRET = "admin-only-secret-for-tests-abcdefghijklmnopqrstuv";

const { default: mongoose } = await import("mongoose");
const { default: app } = await import("../src/app.js");
const { default: Setting } = await import("../src/models/Setting.js");
const { default: AuditLog } = await import("../src/models/AuditLog.js");
const { default: Job } = await import("../src/models/Job.js");
const platform = await import("../src/services/platformSettings.js");
const { validateNewJob, parseJobInput } = await import("../src/validators/jobValidators.js");
const { createJob } = await import("../src/services/jobService.js");
const { updateEmployerJob } = await import("../src/services/employerJobService.js");
const { updateSettings } = await import("../src/services/adminPortalSettingsService.js");
const { executeTool } = await import("../src/services/toolRegistry.js");
const { postJob } = await import("../src/controllers/jobController.js");

const CATEGORIES = [
  { name: "Cook", slug: "cook", active: true },
  { name: "Driver", slug: "driver", active: false }, // disabled
  { name: "Helper", slug: "helper", active: true },
  { name: "Other", slug: "other", active: true },
];
const settings = (over: any = {}) => ({
  platform: { maintenanceMode: false, maintenanceMessage: "", ...(over.platform || {}) },
  jobCategories: over.jobCategories ?? CATEGORIES,
  languages: over.languages ?? ["English", "Hindi", "Marathi"],
  jarvis: { enabled: true, voiceEnabled: true, ...(over.jarvis || {}) },
});

let server;
let base;
before(async () => {
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server?.close();
  platform.resetSettingsCacheForTests();
});
beforeEach(() => platform.primeSettingsCache(settings()));

const call = async (method, path, body?: any) => {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", "X-Requested-With": "hiremate-admin" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})), headers: res.headers };
};

const validJob = (extra = {}) => ({
  jobTitle: "Cook needed",
  location: "Nashik Road",
  salary: 800,
  ...extra,
});

// ── 1. Maintenance mode ────────────────────────────────────────────────────────────────────────
test("maintenance ON: worker, employer and assistant APIs answer 503 with maintenanceMessage", async () => {
  platform.primeSettingsCache(
    settings({ platform: { maintenanceMode: true, maintenanceMessage: "Back at 6 PM" } }),
  );
  for (const [method, path] of [
    ["GET", "/api/jobs"],
    ["GET", "/api/jobs/mine"],
    ["POST", "/api/employer/login"],
    ["POST", "/api/workers/login"],
    ["GET", "/api/notifications"],
    ["GET", "/api/assistant/greeting"],
  ]) {
    const r: any = await call(method, path, method === "POST" ? {} : undefined);
    assert.equal(r.status, 503, `${method} ${path}`);
    assert.equal(r.data.maintenanceMessage, "Back at 6 PM");
    assert.equal(r.data.message, "Back at 6 PM");
    assert.equal(r.data.code, "MAINTENANCE_MODE");
    assert.ok(r.headers.get("retry-after"));
  }
});

test("maintenance ON with no custom message uses a default text", async () => {
  platform.primeSettingsCache(settings({ platform: { maintenanceMode: true } }));
  const r: any = await call("GET", "/api/jobs/mine");
  assert.equal(r.status, 503);
  assert.equal(r.data.maintenanceMessage, platform.DEFAULT_MAINTENANCE_MESSAGE);
});

test("maintenance ON: admin routes, admin login, health check and public settings stay reachable", async () => {
  platform.primeSettingsCache(settings({ platform: { maintenanceMode: true } }));

  const health = await call("GET", "/api/health");
  assert.equal(health.status, 200);

  // No admin cookie → the admin guard answers (401), not the maintenance guard.
  const portal = await call("GET", "/api/admin/portal/settings");
  assert.equal(portal.status, 401);

  // Admin login runs its own validation (400 for an empty body) instead of 503.
  const login: any = await call("POST", "/api/admin/auth/login", {});
  assert.equal(login.status, 400);
  assert.notEqual(login.data.code, "MAINTENANCE_MODE");

  const pub: any = await call("GET", "/api/public/settings");
  assert.equal(pub.status, 200);
  assert.equal(pub.data.maintenance.enabled, true);
});

test("maintenance OFF: worker/employer routes are not blocked", async () => {
  // Reaches the auth layer (401) without touching the database.
  const r = await call("GET", "/api/jobs/mine");
  assert.equal(r.status, 401);
});

// ── 2. Job categories ──────────────────────────────────────────────────────────────────────────
test("public endpoints list only active categories, enabled languages and JARVIS flags", async () => {
  platform.primeSettingsCache(
    settings({ languages: ["English", "Marathi", "Tamil"], jarvis: { voiceEnabled: false } }),
  );
  const cats: any = await call("GET", "/api/public/job-categories");
  assert.equal(cats.status, 200);
  assert.deepEqual(
    cats.data.categories.map((c) => c.slug),
    ["cook", "helper", "other"],
  );

  const pub: any = await call("GET", "/api/public/settings");
  assert.deepEqual(pub.data.languages, ["English", "Marathi", "Tamil"]);
  assert.deepEqual(pub.data.languageCodes, ["en", "mr"]); // Tamil has no translations in the app
  assert.deepEqual(pub.data.jarvis, { enabled: true, voiceEnabled: false });
  assert.equal(pub.data.security, undefined);
  assert.equal(pub.data.notifications, undefined);
});

test("validator accepts an active category (case-insensitive, canonical name) and blank", () => {
  const out: any = validateNewJob(validJob({ category: " cook " }), { categories: CATEGORIES });
  assert.equal(out.category, "Cook");
  assert.equal((validateNewJob(validJob(), { categories: CATEGORIES }) as any).category, undefined);
  assert.equal((validateNewJob(validJob({ category: "" }), { categories: CATEGORIES }) as any).category, "");
});

test("validator rejects a disabled or unknown category on a new job", () => {
  for (const category of ["Driver", "driver", "Astronaut"]) {
    assert.throws(
      () => validateNewJob(validJob({ category }), { categories: CATEGORIES }),
      (err: any) =>
        err.status === 400 && err.extra.field === "category" && Boolean(err.extra.errors.category),
      category,
    );
  }
});

test("an edit may keep the job's existing (now disabled) category but not switch to one", () => {
  const keep: any = parseJobInput(
    { category: "Driver" },
    ({ partial: true, categories: CATEGORIES, currentCategory: "driver" } as any),
  );
  assert.equal(keep.category, "Driver");
  assert.throws(
    () =>
      parseJobInput(
        { category: "Driver" },
        ({ partial: true, categories: CATEGORIES, currentCategory: "Cook" } as any),
      ),
    (err: any) => err.status === 400 && err.extra.field === "category",
  );
});

test("POST /jobs handler returns 400 for a disabled category, before creating anything", async () => {
  const res: any = { code: 200, body: null };
  res.status = (c) => ((res.code = c), res);
  res.json = (b) => ((res.body = b), res);
  await postJob({ auth: { id: "e1" }, body: validJob({ category: "Driver" }) }, res);
  assert.equal(res.code, 400);
  assert.equal(res.body.field, "category");
});

test("createJob refuses a disabled category for every caller (form, JARVIS)", async () => {
  await assert.rejects(
    createJob("e1", { ...validJob({ category: "Driver" }), vacancies: 1 }),
    (err: any) => err.status === 400 && err.extra.field === "category",
  );
});

test("editing an existing job to a disabled category is refused; its own category is untouched", async () => {
  const id = new mongoose.Types.ObjectId();
  const employer = new mongoose.Types.ObjectId();
  const original = Job.findById;
  Job.findById = (async () => ({ _id: id, employer, status: "active", category: "Cook" })) as any;
  try {
    await assert.rejects(
      updateEmployerJob(String(employer), String(id), { category: "Driver" }),
      (err: any) => err.status === 400 && err.extra.field === "category",
    );
  } finally {
    Job.findById = original;
  }
});

test("JARVIS: disabled category is blocked, unknown trade falls back to Other, active passes", async () => {
  const employer = { role: "employer", id: String(new mongoose.Types.ObjectId()) };
  const ask = (category) =>
    executeTool("create_job_post", { category, vacancies: 1 }, employer, { isConfirmed: false });

  await assert.rejects(ask("Driver"), (err: any) => err.status === 400);
  assert.equal((await ask("Mason")).details.category, "Other");
  assert.equal((await ask("cook")).details.category, "Cook");
});

// ── 3. Languages ───────────────────────────────────────────────────────────────────────────────
test("languages map to app codes; with none supported English is kept", async () => {
  platform.primeSettingsCache(settings({ languages: ["hindi", "Marathi"] }));
  assert.deepEqual((await platform.getEnabledLanguages()).codes, ["hi", "mr"]);
  platform.primeSettingsCache(settings({ languages: ["Tamil"] }));
  assert.deepEqual((await platform.getEnabledLanguages()).codes, ["en"]);
});

// ── 4. JARVIS enabled / voiceEnabled ───────────────────────────────────────────────────────────
test("JARVIS off: every assistant endpoint is unavailable (503 JARVIS_DISABLED)", async () => {
  platform.primeSettingsCache(settings({ jarvis: { enabled: false } }));
  for (const [method, path] of [
    ["POST", "/api/assistant/message"],
    ["GET", "/api/assistant/greeting"],
    ["GET", "/api/assistant/briefing"],
    ["POST", "/api/assistant/action"],
    ["POST", "/api/assistant/tts"],
    ["GET", "/api/assistant/tts/stream?id=x"],
  ]) {
    const r: any = await call(method, path, method === "POST" ? {} : undefined);
    assert.equal(r.status, 503, `${method} ${path}`);
    assert.equal(r.data.code, "JARVIS_DISABLED");
  }
  const pub: any = await call("GET", "/api/public/settings");
  assert.deepEqual(pub.data.jarvis, { enabled: false, voiceEnabled: false });
});

test("JARVIS voice off: speech endpoints blocked, the rest of the assistant is not", async () => {
  platform.primeSettingsCache(settings({ jarvis: { voiceEnabled: false } }));
  const tts: any = await call("POST", "/api/assistant/tts", { text: "hello" });
  assert.equal(tts.status, 503);
  assert.equal(tts.data.code, "JARVIS_VOICE_DISABLED");
  const stream: any = await call("GET", "/api/assistant/tts/stream?id=x");
  assert.equal(stream.status, 503);
  assert.equal(stream.data.code, "JARVIS_VOICE_DISABLED");

  // Text assistant still reaches authentication (401 without a token).
  const greeting = await call("GET", "/api/assistant/greeting");
  assert.equal(greeting.status, 401);
});

test("JARVIS on: assistant endpoints are not blocked by the flags", async () => {
  assert.equal((await call("POST", "/api/assistant/tts", { text: "hi" })).status, 401);
  assert.equal((await call("GET", "/api/assistant/greeting")).status, 401);
});

// ── 5. Cache ───────────────────────────────────────────────────────────────────────────────────
function stubDatabase(rawRef) {
  const originalFind = Setting.findOne;
  const readyState = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
  const stub: any = { reads: 0, fail: false };
  Setting.findOne = ((() => {
    stub.reads += 1;
    if (stub.fail) throw new Error("db down");
    const p: any = Promise.resolve(rawRef.value);
    p.lean = async () => rawRef.value;
    return p;
  }) as any);
  Object.defineProperty(mongoose.connection, "readyState", { get: () => 1, configurable: true });
  stub.restore = () => {
    Setting.findOne = originalFind;
    if (readyState) Object.defineProperty(mongoose.connection, "readyState", readyState);
    else delete (mongoose.connection as any).readyState;
    delete process.env.SETTINGS_CACHE_TTL_MS;
    platform.resetSettingsCacheForTests();
  };
  return stub;
}

test("settings are cached for the TTL, then re-read", async () => {
  platform.resetSettingsCacheForTests();
  process.env.SETTINGS_CACHE_TTL_MS = "60";
  const ref = { value: settings() };
  const db: any = stubDatabase(ref);
  try {
    await platform.getPlatformSettings();
    await platform.getPlatformSettings();
    await Promise.all([platform.getPlatformSettings(), platform.getPlatformSettings()]);
    assert.equal(db.reads, 1);
    await new Promise((r) => setTimeout(r, 90));
    await platform.getPlatformSettings();
    assert.equal(db.reads, 2);
  } finally {
    db.restore();
  }
});

test("clearSettingsCache forces the next read to hit the database", async () => {
  platform.resetSettingsCacheForTests();
  const ref = { value: settings() };
  const db: any = stubDatabase(ref);
  try {
    assert.equal((await platform.getPlatformSettings()).platform.maintenanceMode, false);
    ref.value = settings({ platform: { maintenanceMode: true } });
    assert.equal((await platform.getPlatformSettings()).platform.maintenanceMode, false); // still cached
    platform.clearSettingsCache();
    assert.equal((await platform.getPlatformSettings()).platform.maintenanceMode, true);
    assert.equal(db.reads, 2);
  } finally {
    db.restore();
  }
});

test("saving Admin Settings clears the cache immediately", async () => {
  platform.resetSettingsCacheForTests();
  const doc = {
    _id: new mongoose.Types.ObjectId(),
    ...settings(),
    notifications: {},
    moderation: {},
    security: { toObject: () => ({}) },
    save: async () => {},
    toObject() {
      return { ...this };
    },
  };
  const db: any = stubDatabase({ value: doc });
  const originalAudit = AuditLog.create;
  AuditLog.create = ((async () => {}) as any);
  try {
    assert.equal((await platform.getPlatformSettings()).jarvis.voiceEnabled, true);
    await updateSettings({ body: { jarvis: { voiceEnabled: false } }, admin: {} });
    assert.equal((await platform.getPlatformSettings()).jarvis.voiceEnabled, false);
    assert.equal(db.reads >= 3, true); // getSettingsDocument + two cached loads
  } finally {
    AuditLog.create = originalAudit;
    db.restore();
  }
});

test("if the database cannot be read, the last known settings keep applying", async () => {
  platform.resetSettingsCacheForTests();
  process.env.SETTINGS_CACHE_TTL_MS = "0";
  const ref = { value: settings({ platform: { maintenanceMode: true } }) };
  const db: any = stubDatabase(ref);
  try {
    assert.equal((await platform.getPlatformSettings()).platform.maintenanceMode, true);
    db.fail = true;
    assert.equal((await platform.getPlatformSettings()).platform.maintenanceMode, true);
  } finally {
    db.restore();
  }
});

test("with no database connection and no settings, defaults apply immediately (nothing hangs)", async () => {
  platform.resetSettingsCacheForTests();
  const started = Date.now();
  const s = await platform.getPlatformSettings();
  assert.ok(Date.now() - started < 500);
  assert.equal(s.platform.maintenanceMode, false);
  assert.equal(s.jarvis.enabled, true);
  assert.equal(s.jobCategories.filter((c) => c.active).length, 10);
});
