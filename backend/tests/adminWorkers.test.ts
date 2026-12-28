// Needs a disposable MongoDB:  MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-workers-test npm test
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

const BASE = "/api/admin/workers";

async function seed() {
  const employer = await M.Employer.create({ companyName: "Acme Builders", email: "e@example.com", password: "x" });
  const asha = await M.Worker.create({
    name: "Asha Patil", phone: "9000000001", skills: "Painter, Plasterer", location: "Nashik",
    rating: 4.6, totalReviews: 9, experienceYears: 6, serviceAreas: ["Nashik Road"],
    availability: { isAvailable: true, days: ["Mon", "Tue"], from: "08:00", to: "18:00" },
    otp: "123456", about: "Reliable.",
  });
  const ravi = await M.Worker.create({
    name: "Ravi Jadhav", phone: "9000000002", skills: "Plumber", location: "Pune",
    rating: 3.2, totalReviews: 2, experienceYears: 1, availability: { isAvailable: false },
  });
  const meena = await M.Worker.create({ name: "Meena More", phone: "9000000003", skills: "Mason", location: "Nashik" });
  const job = await M.Job.create({ jobTitle: { en: "Wall painting" }, location: { en: "Nashik" }, salary: 900, salaryUnit: "day", employer: employer._id, companyName: "Acme Builders" });
  const job2 = await M.Job.create({ jobTitle: { en: "Plastering" }, location: { en: "Nashik" }, salary: 800, employer: employer._id, companyName: "Acme Builders" });
  await M.Application.create([
    { job: job._id, employer: employer._id, worker: asha._id, status: "completed", rating: 5, review: "Great work" },
    { job: job2._id, employer: employer._id, worker: asha._id, status: "arrived" },
    { job: job._id, employer: employer._id, worker: ravi._id, status: "pending" },
  ]);
  return { asha, ravi, meena };
}

test("worker endpoints require an admin session", { skip }, async () => {
  assert.equal((await fetch(base + BASE)).status, 401);
  const { asha } = await seed();
  assert.equal((await fetch(`${base}${BASE}/${asha._id}`)).status, 401);
});

test("worker, employer tokens cannot reach the admin worker API", { skip }, async () => {
  const { asha } = await seed();
  const { signWorkerToken } = await import("../src/utils/token.js");
  const token = signWorkerToken(asha);
  const res = await fetch(base + BASE, { headers: { Authorization: `Bearer ${token}`, Cookie: `hm_admin_at=${token}` } });
  assert.equal(res.status, 401);
});

test("staff admin needs users.view; Super Admin always passes", { skip }, async () => {
  const bcrypt = (await import("bcryptjs")).default;
  await M.Admin.create({ name: "Staff", email: "staff@example.com", accountType: "staff_admin", passwordHash: await bcrypt.hash(PASSWORD, 4) });
  const s: any = browser();
  await s.call("POST", "/api/admin/auth/login", { body: { email: "staff@example.com", password: PASSWORD } });
  assert.equal((await s.call("GET", BASE)).status, 403);
  await M.Admin.updateOne({ email: "staff@example.com" }, { $set: { permissions: ["dashboard.view"] } });
  assert.equal((await s.call("GET", BASE)).status, 403);
  await M.Admin.updateOne({ email: "staff@example.com" }, { $set: { permissions: ["users.view"] } });
  assert.equal((await s.call("GET", BASE)).status, 200);

  const b: any = await signInSuper();
  assert.equal((await b.call("GET", BASE)).status, 200);
});

test("list returns real workers with pagination metadata and application counts", { skip }, async () => {
  await seed();
  const b: any = await signInSuper();
  const { status, data } = await b.call("GET", `${BASE}?sort=name`);
  assert.equal(status, 200);
  assert.equal(data.pagination.total, 3);
  assert.equal(data.pagination.totalPages, 1);
  assert.deepEqual(data.workers.map((w) => w.name), ["Asha Patil", "Meena More", "Ravi Jadhav"]);
  const asha = data.workers[0];
  assert.deepEqual(asha.skills, ["Painter", "Plasterer"]);
  assert.equal(asha.applicationCount, 2);
  assert.equal(data.workers[1].applicationCount, 0);
  assert.equal(data.workers[1].isAvailable, true);
  assert.ok(!JSON.stringify(data).includes("123456"));
  assert.ok(!("otp" in asha));
});

test("pagination slices results and clamps the limit", { skip }, async () => {
  await seed();
  const b: any = await signInSuper();
  const p1 = (await b.call("GET", `${BASE}?limit=2&page=1&sort=name`)).data;
  const p2 = (await b.call("GET", `${BASE}?limit=2&page=2&sort=name`)).data;
  assert.equal(p1.workers.length, 2);
  assert.equal(p2.workers.length, 1);
  assert.equal(p1.pagination.totalPages, 2);
  assert.notEqual(p1.workers[0].id, p2.workers[0].id);
  const huge = (await b.call("GET", `${BASE}?limit=100000`)).data;
  assert.equal(huge.pagination.limit, 50);
});

test("search and filters narrow the list", { skip }, async () => {
  await seed();
  const b: any = await signInSuper();
  const names = async (qs) => (await b.call("GET", `${BASE}?${qs}&sort=name`)).data.workers.map((w) => w.name);
  assert.deepEqual(await names("search=ravi"), ["Ravi Jadhav"]);
  assert.deepEqual(await names("search=9000000003"), ["Meena More"]);
  assert.deepEqual(await names("skill=plumb"), ["Ravi Jadhav"]);
  assert.deepEqual(await names("location=nashik"), ["Asha Patil", "Meena More"]);
  assert.deepEqual(await names("availability=unavailable"), ["Ravi Jadhav"]);
  assert.deepEqual(await names("availability=available"), ["Asha Patil", "Meena More"]);
  assert.deepEqual(await names("minRating=4"), ["Asha Patil"]);
  assert.deepEqual(await names("minExperience=5"), ["Asha Patil"]);
  assert.deepEqual(await names("search=.*"), []);
});

test("detail returns profile, stats and application history", { skip }, async () => {
  const { asha } = await seed();
  const b: any = await signInSuper();
  const { status, data } = await b.call("GET", `${BASE}/${asha._id}`);
  assert.equal(status, 200);
  assert.equal(data.worker.name, "Asha Patil");
  assert.deepEqual(data.worker.skills, ["Painter", "Plasterer"]);
  assert.equal(data.worker.experienceYears, 6);
  assert.equal(data.worker.rating, 4.6);
  assert.deepEqual(data.worker.availability.days, ["Mon", "Tue"]);
  assert.deepEqual(data.worker.serviceAreas, ["Nashik Road"]);
  assert.equal(data.stats.totalApplications, 2);
  assert.equal(data.stats.activeWork, 1);
  assert.equal(data.stats.completedWork, 1);
  assert.equal(data.applications.length, 2);
  const done = data.applications.find((a) => a.status === "completed");
  assert.equal(done.jobTitle, "Wall painting");
  assert.equal(done.companyName, "Acme Builders");
  assert.equal(done.rating, 5);
  assert.equal(data.historyTruncated, false);
  assert.ok(!JSON.stringify(data).includes("123456"));
});

test("detail: unknown and malformed ids give 404", { skip }, async () => {
  const b: any = await signInSuper();
  assert.equal((await b.call("GET", `${BASE}/64b7f0f0f0f0f0f0f0f0f0f0`)).status, 404);
  assert.equal((await b.call("GET", `${BASE}/not-an-id`)).status, 404);
});

test("no write endpoints exist for workers", { skip }, async () => {
  const { asha } = await seed();
  const b: any = await signInSuper();
  for (const [method, path] of [["POST", BASE], ["PATCH", `${BASE}/${asha._id}`], ["DELETE", `${BASE}/${asha._id}`]]) {
    const res = await b.call(method, path, { body: {} });
    assert.ok([404, 405].includes(res.status), `${method} ${path} -> ${res.status}`);
  }
  assert.equal(await M.Worker.countDocuments(), 3);
});
