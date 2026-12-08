// Needs a disposable MongoDB:  MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-audit-test npm test
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

const URI = process.env.MONGO_TEST_URI;
const skip = URI
  ? false
  : "set MONGO_TEST_URI to a disposable MongoDB database to run these tests";

process.env.MONGODB_URI ||= URI || "mongodb://localhost/unused";
process.env.JWT_SECRET = "worker-employer-secret-for-tests-0123456789";
process.env.ADMIN_JWT_SECRET =
  "admin-only-secret-for-tests-abcdefghijklmnopqrstuv";
process.env.ADMIN_MFA_ENCRYPTION_KEY = "integration-test-mfa-key";
process.env.ADMIN_BCRYPT_COST = "4";
process.env.ADMIN_LOGIN_RATE_LIMIT_MAX = "1000";
process.env.ADMIN_MFA_RATE_LIMIT_MAX = "1000";

const PASSWORD = "Corr3ct-Horse-Battery!";
const P = "/api/admin/portal";
const WORKER_OTP = "987654";
const EMPLOYER_PASSWORD_HASH =
  "$2a$12$employerPasswordHashThatMustNeverBeLogged";
let mongoose, server, base, M;

before(async () => {
  if (!URI) return;
  ({ default: mongoose } = await import("mongoose"));
  await mongoose.connect(URI);
  const [{ default: app }, ...models] = await Promise.all([
    import("../src/app.js"),
    ...[
      "Admin",
      "AdminSession",
      "AdminLoginActivity",
      "Worker",
      "Employer",
      "Job",
      "Application",
      "AuditLog",
      "Setting",
      "JarvisEvent",
    ].map((name) => import(`../src/models/${name}.js`)),
  ]);
  const [prov, crypto, audit] = await Promise.all([
    import("../src/services/adminProvisioningService.js"),
    import("../src/utils/adminCrypto.js"),
    import("../src/services/adminAuditService.js"),
  ]);
  const names = [
    "Admin",
    "AdminSession",
    "Activity",
    "Worker",
    "Employer",
    "Job",
    "Application",
    "AuditLog",
    "Setting",
    "JarvisEvent",
  ];
  M = {
    ...Object.fromEntries(names.map((n, i) => [n, models[i].default])),
    ...prov,
    ...crypto,
    ...audit,
  };
  await Promise.all(names.map((n) => M[n].init()));
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (!URI) return;
  server?.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  if (!URI) return;
  await Promise.all(
    [
      "Admin",
      "AdminSession",
      "Activity",
      "Worker",
      "Employer",
      "Job",
      "Application",
      "AuditLog",
      "Setting",
      "JarvisEvent",
    ].map((n) => M[n].deleteMany({})),
  );
});

function browser() {
  const jar = new Map();
  const b = { jar, csrf: null };
  b.call = async (method, path, { body } = {}) => {
    const h = {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
    };
    if (method !== "GET") h["X-Requested-With"] = "hiremate-admin";
    if (b.csrf && method !== "GET") h["X-CSRF-Token"] = b.csrf;
    if (jar.size) h.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(base + path, {
      method,
      headers: h,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      const k = pair.slice(0, i);
      const v = pair.slice(i + 1);
      if (!v || /expires=thu, 01 jan 1970/i.test(c)) jar.delete(k);
      else jar.set(k, v);
    }
    const text = await res.text();
    let data = {};
    try {
      data = JSON.parse(text);
    } catch {
      /* CSV and other non-JSON bodies */
    }
    if (data.csrfToken) b.csrf = data.csrfToken;
    return { status: res.status, data, text, headers: res.headers };
  };
  return b;
}

async function signInSuper() {
  await M.provisionSuperAdmin({
    name: "Owner",
    email: "owner@example.com",
    password: PASSWORD,
  });
  const b = browser();
  const login = await b.call("POST", "/api/admin/auth/login", {
    body: { email: "owner@example.com", password: PASSWORD },
  });
  const challengeToken = login.data.challengeToken;
  const begin = await b.call("POST", "/api/admin/auth/mfa/setup/begin", {
    body: { challengeToken },
  });
  const confirm = await b.call("POST", "/api/admin/auth/mfa/setup/confirm", {
    body: { challengeToken, code: M.totpAt(begin.data.secret, M.totpStep()) },
  });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.data));
  return b;
}

const lang = (en) => ({ en, hi: en, mr: en });

async function seed() {
  const employer = await M.Employer.create({
    companyName: "Acme Builders",
    email: "acme@example.com",
    password: EMPLOYER_PASSWORD_HASH,
  });
  const worker = await M.Worker.create({
    name: "Asha Patil",
    phone: "9000000001",
    email: "asha@example.com",
    otp: WORKER_OTP,
  });
  const job = await M.Job.create({
    jobTitle: lang("Wall painting"),
    description: lang("Paint rooms"),
    skills: lang("Painting"),
    location: lang("Nashik Road"),
    salary: 900,
    salaryUnit: "day",
    jobType: "one_day",
    category: "Painting",
    vacancies: 2,
    employer: employer._id,
    companyName: "Acme Builders",
    contactInfo: "9111111111",
    city: "Nashik",
    status: "active",
  });
  const application = await M.Application.create({
    job: job._id,
    employer: employer._id,
    worker: worker._id,
    status: "pending",
    applicantName: "Asha P",
    applicantContact: "9000000001",
  });
  return { employer, worker, job, application };
}

const auditRows = (filter = {}) =>
  M.AuditLog.find(filter).sort({ occurredAt: 1, _id: 1 }).lean();

test(
  "a CSV export is audited as an export with type, range, row count and size",
  { skip },
  async () => {
    const b = await signInSuper();
    await seed();
    await M.Worker.create({ name: "Ravi Jadhav", phone: "9000000002" });

    const res = await b.call(
      "GET",
      `${P}/analytics/export?type=workers&days=30`,
    );
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/csv/);

    const rows = await auditRows({ action: "analytics.exported" });
    assert.equal(rows.length, 1);
    const [entry] = rows;
    assert.equal(entry.type, "export");
    assert.equal(entry.module, "analytics");
    assert.equal(entry.actorEmail, "owner@example.com");
    assert.equal(entry.details.exportType, "workers");
    assert.equal(entry.details.format, "csv");
    assert.equal(entry.details.rows, 2);
    assert.equal(entry.details.bytes, Buffer.byteLength(res.text));
    assert.ok(entry.details.from && entry.details.to);
    assert.ok(entry.ip !== undefined);

    // Exports are never collapsed: a second download is a second entry.
    await b.call("GET", `${P}/analytics/export?type=workers`);
    assert.equal(
      await M.AuditLog.countDocuments({ action: "analytics.exported" }),
      2,
    );

    // A rejected export (bad type) writes nothing.
    assert.equal(
      (await b.call("GET", `${P}/analytics/export?type=passwords`)).status,
      400,
    );
    assert.equal(
      await M.AuditLog.countDocuments({ action: "analytics.exported" }),
      2,
    );
  },
);

test(
  "suspend and reactivate store before/after and never copy contact details or secrets",
  { skip },
  async () => {
    const b = await signInSuper();
    const { worker, employer } = await seed();

    const suspend = await b.call("POST", `${P}/workers/${worker._id}/suspend`, {
      body: { reason: "Fake documents reported", confirmation: true },
    });
    assert.equal(suspend.status, 200, JSON.stringify(suspend.data));

    const [suspended] = await auditRows({ action: "worker.suspended" });
    assert.ok(suspended, "worker.suspended entry exists");
    assert.equal(suspended.type, "action");
    assert.equal(suspended.targetId, String(worker._id));
    assert.equal(suspended.before.status, "active");
    assert.equal(suspended.before.suspensionReason, "");
    assert.equal(suspended.after.status, "suspended");
    assert.equal(suspended.after.suspensionReason, "Fake documents reported");
    assert.ok(suspended.after.suspendedAt);
    assert.equal(suspended.details.reason, "Fake documents reported");

    const reactivate = await b.call(
      "POST",
      `${P}/workers/${worker._id}/reactivate`,
      { body: { reason: "Documents verified" } },
    );
    assert.equal(reactivate.status, 200, JSON.stringify(reactivate.data));
    const [reactivated] = await auditRows({ action: "worker.reactivated" });
    assert.equal(reactivated.before.status, "suspended");
    assert.equal(
      reactivated.before.suspensionReason,
      "Fake documents reported",
    );
    assert.equal(reactivated.after.status, "active");
    assert.equal(reactivated.after.suspensionReason, "");

    const eSuspend = await b.call(
      "POST",
      `${P}/employers/${employer._id}/suspend`,
      { body: { reason: "Payment complaints", confirmation: true } },
    );
    assert.equal(eSuspend.status, 200, JSON.stringify(eSuspend.data));
    const [employerEntry] = await auditRows({ action: "employer.suspended" });
    assert.equal(employerEntry.before.status, "active");
    assert.equal(employerEntry.after.status, "suspended");

    // Nothing sensitive from the accounts reaches the trail: OTP, password hash, phone, email.
    const everything = JSON.stringify(await auditRows());
    for (const secret of [
      WORKER_OTP,
      EMPLOYER_PASSWORD_HASH,
      "9000000001",
      "asha@example.com",
      "acme@example.com",
    ]) {
      assert.ok(
        !everything.includes(secret),
        `audit trail must not contain ${secret}`,
      );
    }
  },
);

test(
  "job moderation stores the moderation state before and after",
  { skip },
  async () => {
    const b = await signInSuper();
    const { job } = await seed();
    const res = await b.call("POST", `${P}/jobs/${job._id}/moderate`, {
      body: {
        action: "suspend",
        reason: "Misleading salary",
        confirmation: true,
      },
    });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    const [entry] = await auditRows({ action: "job.suspend" });
    assert.deepEqual(entry.before, {
      moderationStatus: "approved",
      moderationReason: "",
    });
    assert.deepEqual(entry.after, {
      moderationStatus: "suspended",
      moderationReason: "Misleading salary",
    });
    assert.equal(entry.details.lifecycleStatusUnchanged, "active");
  },
);

test(
  "a settings change stores only the changed fields, before and after",
  { skip },
  async () => {
    const b = await signInSuper();
    const res = await b.call("PUT", `${P}/settings`, {
      body: {
        security: { sessionHours: 24, passwordMinLength: 16 },
        platform: { name: "HireMate India" },
        confirmation: "CONFIRM",
      },
    });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    const [entry] = await auditRows({ action: "settings.updated" });
    assert.deepEqual(entry.before, {
      platform: { name: "HireMate" },
      security: { sessionHours: 168, passwordMinLength: 12 },
    });
    assert.deepEqual(entry.after, {
      platform: { name: "HireMate India" },
      security: { sessionHours: 24, passwordMinLength: 16 },
    });
    assert.equal(entry.details.sensitive, true);
    assert.ok(
      !JSON.stringify(entry).includes("CONFIRM"),
      "the confirmation phrase is not stored",
    );

    // A save that changes nothing stores no before/after (empty objects are not persisted), so no noise.
    await b.call("PUT", `${P}/settings`, {
      body: { platform: { name: "HireMate India" } },
    });
    const entries = await auditRows({ action: "settings.updated" });
    assert.equal(Object.keys(entries[1].before || {}).length, 0);
    assert.equal(Object.keys(entries[1].after || {}).length, 0);
  },
);

test(
  "recordAudit itself strips passwords, tokens and hashes from details, before and after",
  { skip },
  async () => {
    const req = {
      admin: {
        _id: new mongoose.Types.ObjectId(),
        name: "Owner",
        email: "owner@example.com",
      },
      ip: "127.0.0.1",
      get: () => "test",
    };
    await M.auditFromRequest(req, {
      action: "test.sensitive",
      module: "test",
      details: {
        password: "plain-pass-123",
        note: "ok",
        nested: { refreshToken: "rt-abc", hash: "h" },
        jwt: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln",
      },
      before: {
        passwordHash: "$2a$12$zzzzzzzzzzzzzzzzzzzzzz",
        status: "active",
      },
      after: { newPassword: "brand-new-pass-456", status: "suspended" },
    });
    const [entry] = await auditRows({ action: "test.sensitive" });
    assert.equal(entry.details.note, "ok");
    assert.equal(entry.before.status, "active");
    assert.equal(entry.after.status, "suspended");
    const raw = JSON.stringify(entry);
    for (const secret of [
      "plain-pass-123",
      "rt-abc",
      "brand-new-pass-456",
      "$2a$12$zzzz",
      "eyJhbGciOiJIUzI1NiJ9",
    ]) {
      assert.ok(!raw.includes(secret), `must not store ${secret}`);
    }
    assert.equal(entry.details.password, "[redacted]");
    assert.equal(entry.after.newPassword, "[redacted]");
  },
);

test(
  "viewing user, application, dashboard, JARVIS and the audit log itself is recorded as type view",
  { skip },
  async () => {
    const b = await signInSuper();
    const { worker, employer, application } = await seed();

    assert.equal(
      (await b.call("GET", `${P}/workers/${worker._id}`)).status,
      200,
    );
    assert.equal(
      (await b.call("GET", `${P}/employers/${employer._id}`)).status,
      200,
    );
    assert.equal(
      (await b.call("GET", `${P}/applications/${application._id}`)).status,
      200,
    );
    assert.equal((await b.call("GET", `${P}/dashboard`)).status, 200);
    assert.equal((await b.call("GET", `${P}/jarvis`)).status, 200);
    assert.equal(
      (await b.call("GET", `${P}/audit?module=workers&search=asha`)).status,
      200,
    );

    const views = await auditRows({ type: "view" });
    const byAction = Object.fromEntries(views.map((v) => [v.action, v]));
    for (const action of [
      "worker.viewed",
      "employer.viewed",
      "application.viewed",
      "dashboard.viewed",
      "jarvis.viewed",
      "audit.viewed",
    ]) {
      assert.ok(byAction[action], `${action} recorded`);
    }
    assert.equal(byAction["worker.viewed"].targetId, String(worker._id));
    assert.equal(byAction["worker.viewed"].targetLabel, "Asha Patil");
    assert.equal(byAction["employer.viewed"].targetLabel, "Acme Builders");
    assert.equal(
      byAction["application.viewed"].targetId,
      String(application._id),
    );
    assert.equal(byAction["audit.viewed"].details.filters.module, "workers");
    assert.equal(
      byAction["audit.viewed"].details.filters.search,
      true,
      "search is recorded as a flag, not copied",
    );
    assert.ok(
      !JSON.stringify(byAction["audit.viewed"]).includes("asha"),
      "the search text is not stored",
    );
    assert.ok(views.every((v) => v.actorEmail === "owner@example.com"));

    // Looking at an audit record is recorded too.
    const record = views[0];
    assert.equal((await b.call("GET", `${P}/audit/${record._id}`)).status, 200);
    assert.equal(
      await M.AuditLog.countDocuments({ action: "audit.record_viewed" }),
      1,
    );
  },
);

test(
  "repeat views inside the window are collapsed; a failed read writes nothing",
  { skip },
  async () => {
    const b = await signInSuper();
    const { worker } = await seed();
    for (let i = 0; i < 3; i += 1)
      await b.call("GET", `${P}/workers/${worker._id}`);
    for (let i = 0; i < 3; i += 1) await b.call("GET", `${P}/dashboard`);
    assert.equal(
      await M.AuditLog.countDocuments({ action: "worker.viewed" }),
      1,
    );
    assert.equal(
      await M.AuditLog.countDocuments({ action: "dashboard.viewed" }),
      1,
    );

    assert.equal(
      (await b.call("GET", `${P}/workers/${new mongoose.Types.ObjectId()}`))
        .status,
      404,
    );
    assert.equal(
      await M.AuditLog.countDocuments({ action: "worker.viewed" }),
      1,
    );

    // Outside the window it is recorded again.
    await M.AuditLog.updateMany(
      { action: "worker.viewed" },
      { $set: { occurredAt: new Date(Date.now() - 2 * 60_000) } },
    );
    await b.call("GET", `${P}/workers/${worker._id}`);
    assert.equal(
      await M.AuditLog.countDocuments({ action: "worker.viewed" }),
      2,
    );
  },
);

test(
  "the audit viewer can filter by event type, and old rows without a type count as changes",
  { skip },
  async () => {
    const b = await signInSuper();
    const { worker } = await seed();
    await b.call("GET", `${P}/workers/${worker._id}`); // view
    await b.call("GET", `${P}/analytics/export?type=jobs`); // export
    await b.call("POST", `${P}/workers/${worker._id}/suspend`, {
      body: { reason: "Policy violation", confirmation: true },
    }); // change
    // A row written before the `type` field existed.
    await M.AuditLog.collection.insertOne({
      actorName: "Legacy",
      actorEmail: "legacy@example.com",
      action: "report.status_changed",
      module: "reports",
      occurredAt: new Date(),
      createdAt: new Date(),
    });

    const list = async (type) =>
      (
        await b.call(
          "GET",
          `${P}/audit?limit=100${type ? `&type=${type}` : ""}`,
        )
      ).data.data;

    const views = await list("view");
    assert.ok(views.length >= 1 && views.every((row) => row.type === "view"));
    const exports = await list("export");
    assert.deepEqual(
      exports.map((row) => row.action),
      ["analytics.exported"],
    );
    const changes = await list("action");
    const changeActions = changes.map((row) => row.action);
    assert.ok(changeActions.includes("worker.suspended"));
    assert.ok(
      changeActions.includes("report.status_changed"),
      "legacy row without type is a change",
    );
    assert.ok(changes.every((row) => row.type === "action"));
    assert.ok(
      !changeActions.some(
        (a) => a.endsWith(".viewed") || a.endsWith(".exported"),
      ),
    );

    assert.equal((await b.call("GET", `${P}/audit?type=bogus`)).status, 400);
  },
);

test(
  "audit options offer the new view/export actions and event types even before any exist",
  { skip },
  async () => {
    const b = await signInSuper();
    const { data } = await b.call("GET", `${P}/audit/options`);
    assert.deepEqual(data.data.types, ["action", "view", "export"]);
    for (const action of [
      "worker.viewed",
      "employer.viewed",
      "application.viewed",
      "dashboard.viewed",
      "analytics.viewed",
      "jarvis.viewed",
      "audit.viewed",
      "audit.record_viewed",
      "analytics.exported",
    ]) {
      assert.ok(
        data.data.actions.includes(action),
        `${action} is offered in the filter`,
      );
    }
    assert.ok(data.data.modules.includes("audit"));
  },
);

test(
  "dashboard 'recent activity' is not flooded by view events",
  { skip },
  async () => {
    const b = await signInSuper();
    const { worker } = await seed();
    await b.call("GET", `${P}/workers/${worker._id}`);
    await b.call("POST", `${P}/workers/${worker._id}/suspend`, {
      body: { reason: "Policy violation", confirmation: true },
    });
    const { data } = await b.call("GET", `${P}/dashboard`);
    const actions = data.data.recent.activities.map((a) => a.action);
    assert.ok(actions.includes("worker.suspended"));
    assert.ok(!actions.some((a) => a.endsWith(".viewed")));
  },
);
