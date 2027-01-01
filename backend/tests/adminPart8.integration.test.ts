// Part 8 integration tests (badges, CSV export, bulk actions, appeals, Super Admin recovery).
// Needs a disposable MongoDB:  MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-part8-test npm test
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

const URI = process.env.MONGO_TEST_URI;
const skip = URI ? false : "set MONGO_TEST_URI to a disposable MongoDB database to run these tests";

process.env.MONGODB_URI ||= URI || "mongodb://localhost/unused";
process.env.JWT_SECRET = "worker-employer-secret-for-tests-0123456789";
process.env.ADMIN_JWT_SECRET = "admin-only-secret-for-tests-abcdefghijklmnopqrstuv";
process.env.ADMIN_MFA_ENCRYPTION_KEY = "integration-test-mfa-key";
process.env.ADMIN_BCRYPT_COST = "4";
process.env.ADMIN_LOGIN_RATE_LIMIT_MAX = "1000";
process.env.ADMIN_MFA_RATE_LIMIT_MAX = "1000";

const PASSWORD = "Corr3ct-Horse-Battery!";
const NEW_PASSWORD = "Fr3sh-Staple-Orbit!9";
let mongoose, bcrypt, server, base, M;

before(async () => {
  if (!URI) return;
  ({ default: mongoose } = await import("mongoose"));
  ({ default: bcrypt } = await import("bcryptjs"));
  await mongoose.connect(URI);
  const [
    { default: app },
    Admin,
    AdminSession,
    Activity,
    Worker,
    Employer,
    Job,
    Application,
    VerificationDocument,
    Report,
    AuditLog,
    Notification,
    RecoveryToken,
    prov,
    crypto,
    tokens,
    recovery,
    passwords,
  ] = await Promise.all([
    import("../src/app.js"),
    import("../src/models/Admin.js"),
    import("../src/models/AdminSession.js"),
    import("../src/models/AdminLoginActivity.js"),
    import("../src/models/Worker.js"),
    import("../src/models/Employer.js"),
    import("../src/models/Job.js"),
    import("../src/models/Application.js"),
    import("../src/models/VerificationDocument.js"),
    import("../src/models/Report.js"),
    import("../src/models/AuditLog.js"),
    import("../src/models/Notification.js"),
    import("../src/models/AdminRecoveryToken.js"),
    import("../src/services/adminProvisioningService.js"),
    import("../src/utils/adminCrypto.js"),
    import("../src/utils/token.js"),
    import("../src/services/adminRecoveryService.js"),
    import("../src/utils/password.js"),
  ]);
  M = {
    Admin: Admin.default,
    AdminSession: AdminSession.default,
    Activity: Activity.default,
    Worker: Worker.default,
    Employer: Employer.default,
    Job: Job.default,
    Application: Application.default,
    VerificationDocument: VerificationDocument.default,
    Report: Report.default,
    AuditLog: AuditLog.default,
    Notification: Notification.default,
    RecoveryToken: RecoveryToken.default,
    ...prov,
    ...crypto,
    ...tokens,
    ...recovery,
    ...passwords,
  };
  await Promise.all(
    [M.Admin, M.AdminSession, M.Activity, M.Report, M.AuditLog, M.Notification, M.RecoveryToken].map((m) => m.init()),
  );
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
      M.Admin, M.AdminSession, M.Activity, M.Worker, M.Employer, M.Job, M.Application,
      M.VerificationDocument, M.Report, M.AuditLog, M.Notification, M.RecoveryToken,
    ].map((m) => m.deleteMany({})),
  );
});

// ── helpers ─────────────────────────────────────────────────────────────────────
function browser() {
  const jar = new Map();
  const b: any = { jar, csrf: null };
  b.raw = async (method, path, { body, withCsrf = true }: any = {}) => {
    const h: any = { "Content-Type": "application/json", Origin: "http://localhost:3000" };
    if (method !== "GET") h["X-Requested-With"] = "hiremate-admin";
    if (b.csrf && withCsrf && method !== "GET") h["X-CSRF-Token"] = b.csrf;
    if (jar.size) h.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      const k = pair.slice(0, i);
      const v = pair.slice(i + 1);
      if (!v || /expires=thu, 01 jan 1970/i.test(c)) jar.delete(k);
      else jar.set(k, v);
    }
    return res;
  };
  b.call = async (method, path, opts) => {
    const res = await b.raw(method, path, opts);
    const data = await res.json().catch(() => ({}));
    if (data.csrfToken) b.csrf = data.csrfToken;
    return { status: res.status, data };
  };
  b.text = async (path) => {
    const res = await b.raw("GET", path);
    return { status: res.status, type: res.headers.get("content-type") || "", text: await res.text() };
  };
  return b;
}

async function signInSuper() {
  await M.provisionSuperAdmin({ name: "Owner", email: "owner@example.com", password: PASSWORD });
  const b: any = browser();
  const login = await b.call("POST", "/api/admin/auth/login", { body: { email: "owner@example.com", password: PASSWORD } });
  const challengeToken = login.data.challengeToken;
  const begin = await b.call("POST", "/api/admin/auth/mfa/setup/begin", { body: { challengeToken } });
  const confirm = await b.call("POST", "/api/admin/auth/mfa/setup/confirm", {
    body: { challengeToken, code: M.totpAt(begin.data.secret, M.totpStep()) },
  });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.data));
  return { b, secret: begin.data.secret, recoveryCodes: confirm.data.recoveryCodes };
}

async function signInStaff(email, permissions) {
  await M.Admin.create({
    name: "Staff Member",
    email,
    accountType: "staff_admin",
    passwordHash: await bcrypt.hash(PASSWORD, 4),
    permissions,
  });
  const b: any = browser();
  const login = await b.call("POST", "/api/admin/auth/login", { body: { email, password: PASSWORD } });
  assert.equal(login.data.stage, "authenticated", JSON.stringify(login.data));
  return b;
}

const lang = (en) => ({ en, hi: en, mr: en });
const mkJob = (employer, title, extra = {}) =>
  M.Job.create({
    jobTitle: lang(title), description: lang("Work to do"), skills: lang("Skill"), location: lang("Nashik"),
    salary: 900, salaryUnit: "day", jobType: "one_day", category: "Painting", employer: employer._id,
    companyName: employer.companyName, status: "active", ...extra,
  });
const mkEmployer = (name, extra = {}) =>
  M.Employer.create({
    companyName: name,
    contactName: `${name} Owner`,
    email: `${name.toLowerCase().replace(/\W+/g, "")}@example.com`,
    password: "secret-hash-value",
    phone: "9876543210",
    address: "123 Main Road",
    city: "Nashik",
    state: "Maharashtra",
    pincode: "422001",
    industry: "Construction",
    about: "A complete employer profile used by integration tests.",
    governmentIdType: "pan",
    governmentIdNumber: "ABCDE1234F",
    governmentIdMasked: "****1234",
    ...extra,
  });
const mkReport = (extra = {}) =>
  M.Report.create({ reference: `R-${Math.random().toString(36).slice(2, 8)}`, reporterType: "worker", subjectType: "job", description: "Something is wrong", ...extra });
const bearer = (token) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const userCall = async (token, method, path, body?: any) => {
  const res = await fetch(base + path, { method, headers: bearer(token), body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

const P = "/api/admin/portal";

// ── 1. badges ───────────────────────────────────────────────────────────────────
test("badges: counts are correct for the Super Admin and need a session", { skip }, async () => {
  const acme = await mkEmployer("Acme");
  await mkEmployer("Zen");
  await mkEmployer("Verified Co", { verified: true });
  await mkEmployer("Suspended Co", { status: "suspended" }); // needs reactivation, not approval
  await mkJob(acme, "Pending job", { moderationStatus: "pending" });
  await mkJob(acme, "Approved job", { moderationStatus: "approved" });
  await mkJob(acme, "Legacy job without moderationStatus");
  await mkReport({ status: "open" });
  await mkReport({ type: "appeal", category: "appeal", status: "open" });
  await mkReport({ status: "resolved" });

  assert.equal((await fetch(base + `${P}/badges`)).status, 401);

  const { b }: any = await signInSuper();
  const res = await b.call("GET", `${P}/badges`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.data, { reports: 2, employers: 2, jobs: 1 });
});

test("badges: a staff admin only receives counts for screens their permissions open", { skip }, async () => {
  const acme = await mkEmployer("Acme");
  await mkJob(acme, "Pending job", { moderationStatus: "pending" });
  await mkReport({ status: "open" });

  const jobsOnly: any = await signInStaff("jobs@example.com", ["jobs.view"]);
  const j = await jobsOnly.call("GET", `${P}/badges`);
  assert.equal(j.status, 200);
  assert.deepEqual(j.data.data, { jobs: 1 });
  assert.ok(!("reports" in j.data.data) && !("employers" in j.data.data), "must not even include a zero for hidden areas");

  const reportsOnly: any = await signInStaff("rep@example.com", ["reports.manage"]);
  assert.deepEqual((await reportsOnly.call("GET", `${P}/badges`)).data.data, { reports: 1 });

  const none: any = await signInStaff("none@example.com", ["dashboard.view"]);
  assert.deepEqual((await none.call("GET", `${P}/badges`)).data.data, {});

  // Permission changes take effect on the next request.
  await M.Admin.updateOne({ email: "jobs@example.com" }, { $set: { permissions: ["jobs.view", "users.view"] } });
  assert.deepEqual((await jobsOnly.call("GET", `${P}/badges`)).data.data, { employers: 1, jobs: 1 });
});

// ── 2. CSV export ───────────────────────────────────────────────────────────────
test("export: needs the export permission on top of view, and is audited", { skip }, async () => {
  await M.Worker.create({ name: "Asha", phone: "9000000001" });
  const viewOnly: any = await signInStaff("view@example.com", ["users.view"]);
  assert.equal((await viewOnly.text(`${P}/workers/export`)).status, 403);
  assert.equal((await viewOnly.text(`${P}/employers/export`)).status, 403);

  const exporter: any = await signInStaff("export@example.com", ["users.view", "users.export"]);
  const ok = await exporter.text(`${P}/workers/export`);
  assert.equal(ok.status, 200);
  assert.match(ok.type, /text\/csv/);
  // users.export does not grant the jobs export
  assert.equal((await exporter.text(`${P}/jobs/export`)).status, 403);

  const logs = await M.AuditLog.find({ action: "workers.exported" }).lean();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].details.rowCount, 1);
  assert.equal(logs[0].actorEmail, "export@example.com");

  const anon = await fetch(`${base}${P}/workers/export`);
  assert.equal(anon.status, 401);
});

test("export: honours the list filters and escapes / neutralises cell content", { skip }, async () => {
  await M.Worker.create({ name: '=HYPERLINK("http://evil.example","click")', phone: "+91 98765 43210", city: "Nashik", skills: ["Plumber, Welder"], status: "suspended", suspensionReason: "line1\nline2" });
  await M.Worker.create({ name: "Normal Worker", phone: "9000000002", city: "Pune" });
  const { b }: any = await signInSuper();

  const all = await b.text(`${P}/workers/export`);
  assert.equal(all.status, 200);
  const lines = all.text.split("\r\n");
  assert.equal(lines[0].startsWith("ID,Name,Phone,Email"), true);
  assert.ok(all.text.includes(`"'=HYPERLINK(""http://evil.example"",""click"")"`), all.text);
  assert.ok(!all.text.includes(',=HYPERLINK'), "no cell may start with a formula character");
  assert.ok(all.text.includes("+91 98765 43210"), "phone numbers stay readable");
  assert.ok(all.text.includes('"Plumber, Welder"'), "commas are quoted");
  assert.ok(all.text.includes('"line1\nline2"'), "line breaks are quoted");

  const suspended = await b.text(`${P}/workers/export?status=suspended`);
  assert.ok(suspended.text.includes("HYPERLINK"));
  assert.ok(!suspended.text.includes("Normal Worker"), "the status filter must apply");

  const city = await b.text(`${P}/workers/export?location=Pune`);
  assert.ok(city.text.includes("Normal Worker") && !city.text.includes("HYPERLINK"));

  const audit = await M.AuditLog.find({ action: "workers.exported" }).sort({ occurredAt: 1 }).lean();
  assert.equal(audit.length, 3);
  assert.equal(audit[1].details.filters.status, "suspended");
});

test("export: employers and jobs never leak password data, and jobs carry the employer", { skip }, async () => {
  const acme = await mkEmployer("=cmd|' /C calc'!A0 Ltd", { phone: "9111111111" });
  await mkJob(acme, "Wall painting", { moderationStatus: "pending" });
  const { b }: any = await signInSuper();

  const emp = await b.text(`${P}/employers/export`);
  assert.equal(emp.status, 200);
  assert.ok(!emp.text.includes("secret-hash-value"), "password hash must never be exported");
  assert.ok(emp.text.includes("'=cmd"), "company name formula neutralised");
  assert.ok(emp.text.split("\r\n")[0].includes("Verified"));

  const jobs = await b.text(`${P}/jobs/export?moderationStatus=pending`);
  assert.equal(jobs.status, 200);
  assert.ok(jobs.text.includes("Wall painting") && jobs.text.includes("'=cmd"));
  const none = await b.text(`${P}/jobs/export?moderationStatus=rejected`);
  assert.equal(none.text.split("\r\n").length, 1, "header only when nothing matches");
});

// ── 3. bulk actions ─────────────────────────────────────────────────────────────
test("bulk suspend: per-item audit entries, partial failure reporting, shared bulkId", { skip }, async () => {
  const [a, b2, c] = await M.Worker.create([
    { name: "A", phone: "9000000011" }, { name: "B", phone: "9000000012" }, { name: "C", phone: "9000000013" },
  ]);
  const already = await M.Worker.create({ name: "Already", phone: "9000000014", status: "suspended" });
  const ghost = new mongoose.Types.ObjectId();
  const { b }: any = await signInSuper();

  const res = await b.call("POST", `${P}/bulk/workers`, {
    body: { action: "suspend", reason: "Repeated no-shows", confirmation: true, ids: [a._id, b2._id, c._id, already._id, ghost].map(String) },
  });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  const s = res.data.data;
  assert.equal(s.requested, 5);
  assert.equal(s.succeeded, 3);
  assert.equal(s.failed, 2);
  assert.equal(s.results.find((r) => r.id === String(already._id)).ok, false);
  assert.equal(s.results.find((r) => r.id === String(ghost)).ok, false);

  for (const w of [a, b2, c]) {
    const fresh = await M.Worker.findById(w._id);
    assert.equal(fresh.status, "suspended");
    assert.equal(fresh.suspensionReason, "Repeated no-shows");
  }

  const perItem = await M.AuditLog.find({ action: "worker.suspended" }).lean();
  assert.equal(perItem.length, 3, "one separate audit entry per changed item");
  assert.deepEqual(perItem.map((l) => l.targetId).sort(), [a, b2, c].map((w) => String(w._id)).sort());
  assert.ok(perItem.every((l) => l.details.bulk === true && l.details.bulkId === s.bulkId && l.details.reason === "Repeated no-shows"));

  const summary = await M.AuditLog.find({ action: "bulk.workers.suspend" }).lean();
  assert.equal(summary.length, 1);
  assert.equal(summary[0].details.succeeded, 3);
  assert.equal(summary[0].details.failed, 2);
  assert.equal(summary[0].details.bulkId, s.bulkId);
});

test("bulk: confirmation, reason, CSRF and permissions are enforced and nothing changes on rejection", { skip }, async () => {
  const w = await M.Worker.create({ name: "A", phone: "9000000021" });
  const { b }: any = await signInSuper();
  const ids = [String(w._id)];

  const noConfirm = await b.call("POST", `${P}/bulk/workers`, { body: { action: "suspend", reason: "Valid reason", ids } });
  assert.equal(noConfirm.status, 400);
  const noReason = await b.call("POST", `${P}/bulk/workers`, { body: { action: "suspend", confirmation: true, ids } });
  assert.equal(noReason.status, 400);
  const badAction = await b.call("POST", `${P}/bulk/workers`, { body: { action: "approve", confirmation: true, ids } });
  assert.equal(badAction.status, 400);
  const noCsrf = await b.call("POST", `${P}/bulk/workers`, { withCsrf: false, body: { action: "suspend", reason: "Valid reason", confirmation: true, ids } });
  assert.equal(noCsrf.status, 403);
  assert.equal((await M.Worker.findById(w._id)).status, "active");
  assert.equal(await M.AuditLog.countDocuments({ action: /suspend/ }), 0);

  const viewer: any = await signInStaff("viewer@example.com", ["users.view", "jobs.manage"]);
  const forbidden = await viewer.call("POST", `${P}/bulk/workers`, { body: { action: "suspend", reason: "Valid reason", confirmation: true, ids } });
  assert.equal(forbidden.status, 403);
  assert.equal((await M.Worker.findById(w._id)).status, "active");
});

test("bulk approve: employers are verified and jobs approved, each with its own audit entry", { skip }, async () => {
  const e1 = await mkEmployer("One");
  const e2 = await mkEmployer("Two");
  const e3 = await mkEmployer("Three", { verified: true });
  const e4 = await mkEmployer("Four", { status: "suspended" });
  for (const employer of [e1, e2]) {
    await M.VerificationDocument.create({
      ownerType: "employer",
      ownerId: employer._id,
      docType: "pan",
      title: "PAN card",
      filename: "pan.pdf",
      contentType: "application/pdf",
      sizeBytes: 10,
      data: Buffer.from("%PDF-1.4 test"),
    });
  }
  const j1 = await mkJob(e1, "J1", { moderationStatus: "pending" });
  const j2 = await mkJob(e1, "J2", { moderationStatus: "pending" });
  const { b }: any = await signInSuper();

  const emp = await b.call("POST", `${P}/bulk/employers`, { body: { action: "approve", confirmation: true, ids: [e1, e2, e3, e4].map((e) => String(e._id)) } });
  assert.equal(emp.status, 200);
  assert.equal(emp.data.data.succeeded, 2);
  assert.equal(emp.data.data.failed, 2, "already-verified and suspended employers are reported, not changed");
  assert.equal((await M.Employer.findById(e1._id)).verified, true);
  assert.equal((await M.Employer.findById(e4._id)).verified, false);
  assert.equal(await M.AuditLog.countDocuments({ action: "employer.approved" }), 2);

  const jobs = await b.call("POST", `${P}/bulk/jobs`, { body: { action: "approve", confirmation: true, ids: [j1, j2].map((j) => String(j._id)) } });
  assert.equal(jobs.data.data.succeeded, 2);
  assert.equal((await M.Job.findById(j1._id)).moderationStatus, "approved");
  const jobAudit = await M.AuditLog.find({ action: "job.approve" }).lean();
  assert.equal(jobAudit.length, 2);
  assert.ok(jobAudit.every((l) => l.details.bulkId === jobs.data.data.bulkId));

  const suspend = await b.call("POST", `${P}/bulk/jobs`, { body: { action: "suspend", reason: "Misleading pay", confirmation: true, ids: [String(j1._id)] } });
  assert.equal(suspend.data.data.succeeded, 1);
  assert.equal((await M.Job.findById(j1._id)).moderationStatus, "suspended");
});

// ── 4. appeals ──────────────────────────────────────────────────────────────────
async function suspendedWorker(extra = {}) {
  const worker = await M.Worker.create({
    name: "Suspended Sam", phone: "9000000031", status: "suspended", suspendedAt: new Date(),
    suspensionReason: "INTERNAL: suspected fraud ring", ...extra,
  });
  return { worker, token: M.signWorkerToken(worker) };
}

test("appeals: a suspended user is blocked everywhere except /auth/me and the appeal API", { skip }, async () => {
  const { token } = await suspendedWorker();
  const blocked: any = await userCall(token, "GET", "/api/workers/job-alerts");
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, "ACCOUNT_SUSPENDED");
  assert.equal((await userCall(token, "GET", "/api/notifications")).status, 403);

  const me: any = await userCall(token, "GET", "/api/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.data.user.status, "suspended");

  const mine: any = await userCall(token, "GET", "/api/appeals/mine");
  assert.equal(mine.status, 200);
  assert.equal(mine.data.suspended, true);
  assert.equal(mine.data.canAppeal, true);
  assert.ok(!JSON.stringify(mine.data).includes("INTERNAL"), "the internal suspension reason must not be shown to the user");

  // An active user cannot use the appeal form.
  const active = await M.Worker.create({ name: "Fine", phone: "9000000032" });
  const activeToken = M.signWorkerToken(active);
  assert.equal((await userCall(activeToken, "POST", "/api/appeals", { message: "x".repeat(40) })).status, 409);
  assert.equal((await userCall(activeToken, "GET", "/api/workers/job-alerts")).status !== 403, true);

  assert.equal((await fetch(`${base}/api/appeals/mine`)).status, 401);
});

test("appeals: validation, one pending appeal at a time, shows up in Reports as type 'appeal'", { skip }, async () => {
  const { worker, token } = await suspendedWorker();
  assert.equal((await userCall(token, "POST", "/api/appeals", { message: "too short" })).status, 400);

  const sent: any = await userCall(token, "POST", "/api/appeals", { message: "I was on a hospital visit on those days, please review." });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  assert.match(sent.data.appeal.reference, /^APL-\d{8}-[0-9A-F]{6}$/);

  const again = await userCall(token, "POST", "/api/appeals", { message: "Second attempt while the first is pending." });
  assert.equal(again.status, 409);

  const mine: any = await userCall(token, "GET", "/api/appeals/mine");
  assert.equal(mine.data.canAppeal, false);
  assert.equal(mine.data.reason, "pending");
  assert.equal(mine.data.appeal.status, "open");

  const { b }: any = await signInSuper();
  const list = await b.call("GET", `${P}/reports?type=appeal`);
  assert.equal(list.status, 200);
  assert.equal(list.data.data.length, 1);
  const row = list.data.data[0];
  assert.equal(row.type, "appeal");
  assert.equal(row.reporterType, "worker");
  assert.equal(row.appeal.accountId, String(worker._id));
  assert.equal(row.description, "I was on a hospital visit on those days, please review.");

  // ordinary reports are not mixed in, and legacy reports (no type) count as reports
  await mkReport({});
  assert.equal((await b.call("GET", `${P}/reports?type=appeal`)).data.data.length, 1);
  assert.equal((await b.call("GET", `${P}/reports?type=report`)).data.data.length, 1);
  assert.equal((await b.call("GET", `${P}/badges`)).data.data.reports, 2);
});

test("appeals: an employer can appeal too", { skip }, async () => {
  const employer = await mkEmployer("Acme", { status: "suspended", suspendedAt: new Date() });
  const token = M.signEmployerToken(employer);
  assert.equal(((await userCall(token, "GET", "/api/employer/dashboard")).data as any).code, "ACCOUNT_SUSPENDED");
  const sent = await userCall(token, "POST", "/api/appeals", { message: "We corrected the pay rate that was flagged." });
  assert.equal(sent.status, 201);
  const report = await M.Report.findOne({ type: "appeal" });
  assert.equal(report.reporterType, "employer");
  assert.equal(report.subjectLabel, "Acme");
});

test("appeals: denial needs a user-facing message, keeps the account suspended, notifies and starts a cooldown", { skip }, async () => {
  const { worker, token } = await suspendedWorker();
  await userCall(token, "POST", "/api/appeals", { message: "Please review my account, it was a mistake." });
  const report = await M.Report.findOne({ type: "appeal" });
  const { b }: any = await signInSuper();
  const decide = (body) => b.call("POST", `${P}/reports/${report._id}/appeal-decision`, { body });

  assert.equal((await decide({ decision: "deny", confirmation: true })).status, 400, "a denial needs a message");
  assert.equal((await decide({ decision: "deny", message: "Not enough detail", confirmation: false })).status, 400);
  assert.equal((await decide({ decision: "maybe", confirmation: true })).status, 400);
  // the generic status endpoint must not be a back door
  const viaStatus = await b.call("POST", `${P}/reports/${report._id}/status`, { body: { status: "rejected", note: "closing quietly" } });
  assert.equal(viaStatus.status, 400);

  const denied = await decide({ decision: "deny", message: "Evidence shows repeated no-shows.", confirmation: true });
  assert.equal(denied.status, 200, JSON.stringify(denied.data));
  assert.equal((await M.Worker.findById(worker._id)).status, "suspended");

  const fresh = await M.Report.findById(report._id);
  assert.equal(fresh.status, "rejected");
  assert.equal(fresh.appeal.decision, "denied");

  const note = await M.Notification.find({ recipient: worker._id, type: "appeal_denied" }).lean();
  assert.equal(note.length, 1);
  assert.match(note[0].message, /repeated no-shows/i);
  assert.equal((await M.AuditLog.find({ action: "appeal.denied" })).length, 1);

  const mine: any = await userCall(token, "GET", "/api/appeals/mine");
  assert.equal(mine.data.appeal.decision, "denied");
  assert.equal(mine.data.appeal.decisionNote, "Evidence shows repeated no-shows.");
  assert.equal(mine.data.reason, "cooldown");
  assert.equal((await userCall(token, "POST", "/api/appeals", { message: "Appealing again immediately, please." })).status, 429);

  assert.equal((await decide({ decision: "deny", message: "Twice?", confirmation: true })).status, 409, "decided appeals are final");
});

test("appeals: approval reactivates the account, writes both audit entries and notifies the user", { skip }, async () => {
  const { worker, token } = await suspendedWorker();
  await userCall(token, "POST", "/api/appeals", { message: "Please review my account, it was a mistake." });
  const report = await M.Report.findOne({ type: "appeal" });

  // A staff admin with reports.manage but WITHOUT users.manage cannot approve (it reactivates a user).
  const reportsOnly: any = await signInStaff("rep@example.com", ["reports.manage"]);
  const blocked = await reportsOnly.call("POST", `${P}/reports/${report._id}/appeal-decision`, { body: { decision: "approve", confirmation: true } });
  assert.equal(blocked.status, 403);
  assert.equal((await M.Worker.findById(worker._id)).status, "suspended");

  const { b }: any = await signInSuper();
  const ok = await b.call("POST", `${P}/reports/${report._id}/appeal-decision`, { body: { decision: "approve", message: "Welcome back.", confirmation: true } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));

  const fresh = await M.Worker.findById(worker._id);
  assert.equal(fresh.status, "active");
  assert.equal(fresh.suspensionReason, "");

  const decided = await M.Report.findById(report._id);
  assert.equal(decided.status, "resolved");
  assert.equal(decided.appeal.decision, "approved");

  assert.equal((await M.AuditLog.find({ action: "appeal.approved" })).length, 1);
  const reactivated = await M.AuditLog.find({ action: "worker.reactivated" }).lean();
  assert.equal(reactivated.length, 1);
  assert.equal(reactivated[0].details.viaAppeal, decided.reference);

  const notes = await M.Notification.find({ recipient: worker._id, type: "appeal_approved" }).lean();
  assert.equal(notes.length, 1);

  // The user can use the app again, and sees the notification.
  const back: any = await userCall(token, "GET", "/api/notifications");
  assert.equal(back.status, 200);
  assert.ok(back.data.notifications.some((n) => n.type === "appeal_approved"));
});

test("appeals: after the cooldown a new appeal is accepted", { skip }, async () => {
  const { token } = await suspendedWorker();
  await userCall(token, "POST", "/api/appeals", { message: "First appeal, please review my account." });
  const { b }: any = await signInSuper();
  const first = await M.Report.findOne({ type: "appeal" });
  await b.call("POST", `${P}/reports/${first._id}/appeal-decision`, { body: { decision: "deny", message: "Not enough detail.", confirmation: true } });
  await M.Report.updateOne({ _id: first._id }, { $set: { resolvedAt: new Date(Date.now() - 48 * 3600_000) } });
  const second = await userCall(token, "POST", "/api/appeals", { message: "Second appeal with the extra documents." });
  assert.equal(second.status, 201, JSON.stringify(second.data));
});

// ── 5. Super Admin recovery ─────────────────────────────────────────────────────
test("recovery: issue token -> reset password; MFA stays enforced, all sessions die, token is single-use", { skip }, async () => {
  const { b, secret, recoveryCodes }: any = await signInSuper();
  assert.equal((await b.call("GET", `${P}/dashboard`)).status, 200, "session works before recovery");

  const { token } = await M.issueRecoveryToken({ host: "test" });
  const stored = await M.RecoveryToken.findOne({});
  assert.ok(stored.tokenHash && stored.tokenHash !== token, "only a hash of the token is stored");

  const anon: any = browser();
  const recover = (body) => anon.call("POST", "/api/admin/auth/recover", { body });
  const base_ = { email: "owner@example.com", token, newPassword: NEW_PASSWORD };

  // wrong token -> generic failure, counted
  const wrong = await recover({ ...base_, token: "x".repeat(43), recoveryCode: recoveryCodes[0] });
  assert.equal(wrong.status, 400);
  assert.equal((await M.RecoveryToken.findOne({})).attempts, 1);
  // unknown email is indistinguishable
  const unknown = await recover({ ...base_, email: "nobody@example.com", recoveryCode: recoveryCodes[0] });
  assert.equal(unknown.status, 400);
  assert.equal(unknown.data.message, wrong.data.message);
  // weak password is rejected without spending the token or the MFA code
  const weak = await recover({ ...base_, newPassword: "short", recoveryCode: recoveryCodes[0] });
  assert.equal(weak.status, 400);
  // MFA is mandatory when enabled: the right token alone is not enough
  const noMfa = await recover(base_);
  assert.equal(noMfa.status, 400);
  assert.match(noMfa.data.message, /authenticator|recovery code/i);
  assert.equal(await M.RecoveryToken.countDocuments({}), 1, "token survives failed MFA step");
  assert.equal((await M.Admin.findOne({ email: "owner@example.com" }).select("+passwordHash").then((a) => M.verifyPassword(PASSWORD, a.passwordHash))), true, "password unchanged so far");
  // a wrong MFA code fails
  const badCode = await recover({ ...base_, code: "000000" });
  assert.ok([401, 429].includes(badCode.status));

  const ok = await recover({ ...base_, recoveryCode: recoveryCodes[1] });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(await M.RecoveryToken.countDocuments({}), 0, "token is consumed");
  assert.equal(ok.data.token, undefined);
  assert.equal(anon.jar.size, 0, "recovery never signs anyone in (no session cookies)");

  // every earlier session is dead
  assert.equal((await b.call("GET", `${P}/dashboard`)).status, 401);
  assert.equal((await b.call("POST", "/api/admin/auth/refresh")).status, 401);
  const live = await M.AdminSession.countDocuments({ revokedAt: { $exists: false } });
  assert.equal(live, 0);

  // MFA was NOT disabled or reset
  const admin = await M.Admin.findOne({ email: "owner@example.com" }).select("+recoveryCodes +mfa.secretEnc");
  assert.equal(admin.mfa.enabled, true);
  assert.ok(admin.mfa.secretEnc);
  assert.equal(admin.recoveryCodes.filter((c) => c.usedAt).length, 1, "the recovery code that was used is burned");

  // single use
  const replay = await recover({ ...base_, recoveryCode: recoveryCodes[2] });
  assert.equal(replay.status, 400);

  // the old password no longer works; the new one works but still demands MFA
  const oldLogin = await (browser() as any).call("POST", "/api/admin/auth/login", { body: { email: "owner@example.com", password: PASSWORD } });
  assert.equal(oldLogin.status, 401);
  const fresh: any = browser();
  const newLogin = await fresh.call("POST", "/api/admin/auth/login", { body: { email: "owner@example.com", password: NEW_PASSWORD } });
  assert.equal(newLogin.status, 200);
  assert.equal(newLogin.data.stage, "mfa_required");
  const verified = await fresh.call("POST", "/api/admin/auth/mfa/verify", {
    body: { challengeToken: newLogin.data.challengeToken, code: M.totpAt(secret, M.totpStep() + 1) },
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.data));

  // audit trail
  assert.ok(await M.AuditLog.exists({ action: "admin.recovery_issued" }));
  const done = await M.AuditLog.findOne({ action: "admin.password_recovered" }).lean();
  assert.equal(done.details.mfaChecked, true);
  assert.equal(done.details.mfaMethod, "recovery_code");
  assert.ok(await M.Activity.exists({ event: "password_recovered" }));
});

test("recovery: expired and over-guessed tokens stop working; staff admins and unknown accounts cannot use it", { skip }, async () => {
  const { recoveryCodes } = await signInSuper();
  const anon: any = browser();
  const recover = (body) => anon.call("POST", "/api/admin/auth/recover", { body });

  const { token } = await M.issueRecoveryToken({});
  // 5 wrong guesses lock the token, even for the right value afterwards
  for (let i = 0; i < 5; i += 1)
    assert.equal((await recover({ email: "owner@example.com", token: `${"y".repeat(42)}${i}`, newPassword: NEW_PASSWORD, recoveryCode: recoveryCodes[0] })).status, 400);
  assert.equal(await M.RecoveryToken.countDocuments({}), 0);
  assert.equal((await recover({ email: "owner@example.com", token, newPassword: NEW_PASSWORD, recoveryCode: recoveryCodes[0] })).status, 400);

  // expiry
  const second = await M.issueRecoveryToken({});
  await M.RecoveryToken.updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await recover({ email: "owner@example.com", token: second.token, newPassword: NEW_PASSWORD, recoveryCode: recoveryCodes[0] })).status, 400);

  // staff admins are never recoverable through this path
  await M.Admin.create({ name: "Staff", email: "staff@example.com", accountType: "staff_admin", passwordHash: await bcrypt.hash(PASSWORD, 4) });
  assert.equal((await recover({ email: "staff@example.com", token: second.token, newPassword: NEW_PASSWORD })).status, 400);

  // cancelling invalidates an outstanding token
  const third = await M.issueRecoveryToken({});
  assert.equal((await M.cancelRecoveryToken()).cancelled, 1);
  assert.equal((await recover({ email: "owner@example.com", token: third.token, newPassword: NEW_PASSWORD, recoveryCode: recoveryCodes[0] })).status, 400);
});

test("recovery: issuing a new token replaces the old one; no Super Admin -> clear error", { skip }, async () => {
  await assert.rejects(() => M.issueRecoveryToken({}), /No Super Admin exists/);
  await signInSuper();
  const one = await M.issueRecoveryToken({});
  const two = await M.issueRecoveryToken({});
  assert.notEqual(one.token, two.token);
  assert.equal(await M.RecoveryToken.countDocuments({}), 1);
});
