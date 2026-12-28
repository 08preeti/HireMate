// Needs a disposable MongoDB:  MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-dashboard-test npm test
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
let mongoose, server, base, M;

before(async () => {
  if (!URI) return;
  ({ default: mongoose } = await import("mongoose"));
  await mongoose.connect(URI);
  const [{ default: app }, Admin, AdminSession, Activity, Worker, Employer, Job, Application, prov, crypto] =
    await Promise.all([
      import("../src/app.js"),
      import("../src/models/Admin.js"),
      import("../src/models/AdminSession.js"),
      import("../src/models/AdminLoginActivity.js"),
      import("../src/models/Worker.js"),
      import("../src/models/Employer.js"),
      import("../src/models/Job.js"),
      import("../src/models/Application.js"),
      import("../src/services/adminProvisioningService.js"),
      import("../src/utils/adminCrypto.js"),
    ]);
  M = {
    Admin: Admin.default,
    AdminSession: AdminSession.default,
    Activity: Activity.default,
    Worker: Worker.default,
    Employer: Employer.default,
    Job: Job.default,
    Application: Application.default,
    ...prov,
    ...crypto,
  };
  await Promise.all([M.Admin.init(), M.AdminSession.init(), M.Activity.init()]);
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
    [M.Admin, M.AdminSession, M.Activity, M.Worker, M.Employer, M.Job, M.Application].map((m) => m.deleteMany({})),
  );
});

function browser() {
  const jar = new Map();
  const b: any = { jar, csrf: null };
  b.call = async (method, path, { body }: any = {}) => {
    const h: any = { "Content-Type": "application/json", Origin: "http://localhost:3000" };
    if (method !== "GET") h["X-Requested-With"] = "hiremate-admin";
    if (b.csrf && method !== "GET") h["X-CSRF-Token"] = b.csrf;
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
    const data: any = await res.json().catch(() => ({}));
    if (data.csrfToken) b.csrf = data.csrfToken;
    return { status: res.status, data };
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
  return b;
}

const jobDoc = (employer, extra = {}) => ({
  jobTitle: { en: "Painter" },
  location: { en: "Nashik" },
  salary: 800,
  salaryUnit: "day",
  employer,
  companyName: "Acme Builders",
  ...extra,
});

test("dashboard overview requires an admin session", { skip }, async () => {
  const res = await fetch(base + "/api/admin/dashboard/overview");
  assert.equal(res.status, 401);
});

test("dashboard overview returns zeros on an empty database", { skip }, async () => {
  const b: any = await signInSuper();
  const res = await b.call("GET", "/api/admin/dashboard/overview");
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.totals, {
    workers: 0,
    employers: 0,
    jobs: 0,
    applications: 0,
    activeWork: 0,
    completedWork: 0,
  });
  assert.deepEqual(res.data.recent, { workers: [], employers: [], jobs: [], applications: [] });
});

test("dashboard overview reports real counts, active and completed work", { skip }, async () => {
  const employer = await M.Employer.create({ companyName: "Acme Builders", email: "e@example.com", password: "x" });
  const w1 = await M.Worker.create({ name: "Asha", phone: "9000000001", location: "Nashik" });
  const w2 = await M.Worker.create({ name: "Ravi", phone: "9000000002" });
  const w3 = await M.Worker.create({ name: "Meena", phone: "9000000003" });
  const w4 = await M.Worker.create({ name: "Kiran", phone: "9000000004" });
  const w5 = await M.Worker.create({ name: "Sunil", phone: "9000000005" });
  const job = await M.Job.create(jobDoc(employer._id));
  const job2 = await M.Job.create(jobDoc(employer._id, { jobTitle: { en: "Mason" } }));

  const app = (worker, status, j = job) => ({ job: j._id, employer: employer._id, worker: worker._id, status });
  await M.Application.create([
    app(w1, "pending"),
    app(w2, "confirmed"),
    app(w3, "arrived"),
    app(w4, "completed"),
    app(w5, "cancelled"),
    app(w1, "on_the_way", job2),
  ]);

  const b: any = await signInSuper();
  const res = await b.call("GET", "/api/admin/dashboard/overview");
  assert.equal(res.status, 200);
  assert.deepEqual(res.data.totals, {
    workers: 5,
    employers: 1,
    jobs: 2,
    applications: 6,
    activeWork: 3,
    completedWork: 1,
  });
});

test("recent lists are newest first, capped at 5 and carry no secrets or photos", { skip }, async () => {
  const employer = await M.Employer.create({ companyName: "Acme Builders", email: "e@example.com", password: "secret-hash" });
  for (let i = 0; i < 7; i++) {
    await M.Worker.create({ name: `Worker ${i}`, phone: `90000001${i}0`, otp: "123456" });
    await new Promise((r) => setTimeout(r, 5));
  }
  const worker = await M.Worker.findOne({ name: "Worker 6" });
  const job = await M.Job.create(jobDoc(employer._id, { photos: [{ contentType: "image/png", data: Buffer.from("x") }], photoCount: 1 }));
  await M.Application.create({ job: job._id, employer: employer._id, worker: worker._id });

  const b: any = await signInSuper();
  const { data } = await b.call("GET", "/api/admin/dashboard/overview");
  assert.equal(data.recent.workers.length, 5);
  assert.equal(data.recent.workers[0].name, "Worker 6");
  assert.equal(data.recent.employers[0].companyName, "Acme Builders");
  assert.equal(data.recent.jobs[0].title, "Painter");
  assert.equal(data.recent.applications[0].workerName, "Worker 6");
  assert.equal(data.recent.applications[0].jobTitle, "Painter");
  assert.equal(data.recent.applications[0].status, "pending");

  const raw = JSON.stringify(data);
  for (const leak of ["secret-hash", "123456", "otp", "password", "photos", "data\":{"]) assert.ok(!raw.includes(leak), `leaked ${leak}`);
});

test("staff admin needs dashboard.view for the overview", { skip }, async () => {
  const bcrypt = (await import("bcryptjs")).default;
  await M.Admin.create({
    name: "Staff",
    email: "staff@example.com",
    accountType: "staff_admin",
    passwordHash: await bcrypt.hash(PASSWORD, 4),
  });
  const s: any = browser();
  await s.call("POST", "/api/admin/auth/login", { body: { email: "staff@example.com", password: PASSWORD } });
  assert.equal((await s.call("GET", "/api/admin/dashboard/overview")).status, 403);
  await M.Admin.updateOne({ email: "staff@example.com" }, { $set: { permissions: ["dashboard.view"] } });
  assert.equal((await s.call("GET", "/api/admin/dashboard/overview")).status, 200);
});

test("worker tokens cannot read the admin dashboard", { skip }, async () => {
  const { signWorkerToken } = await import("../src/utils/token.js");
  const worker = await M.Worker.create({ name: "Asha", phone: "9000000001" });
  const token = signWorkerToken(worker);
  const res = await fetch(base + "/api/admin/dashboard/overview", {
    headers: { Authorization: `Bearer ${token}`, Cookie: `hm_admin_at=${token}` },
  });
  assert.equal(res.status, 401);
});
