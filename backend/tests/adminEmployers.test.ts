// Needs a disposable MongoDB:  MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-employers-test npm test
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

const BASE = "/api/admin/employers";

async function seed() {
  const acme = await M.Employer.create({ companyName: "Acme Builders", email: "acme@example.com", password: "secret-hash" });
  const zen = await M.Employer.create({ companyName: "Zen Interiors", email: "zen@example.com", password: "secret-hash" });
  const idle = await M.Employer.create({ companyName: "Idle Co", email: "idle@example.com", password: "secret-hash" });
  const asha = await M.Worker.create({ name: "Asha Patil", phone: "9000000001" });
  const ravi = await M.Worker.create({ name: "Ravi Jadhav", phone: "9000000002" });
  const job1 = await M.Job.create({ jobTitle: { en: "Wall painting" }, location: { en: "Nashik" }, salary: 900, salaryUnit: "day", employer: acme._id, companyName: "Acme Builders", contactInfo: "9111111111", city: "Nashik", status: "active" });
  const job2 = await M.Job.create({ jobTitle: { en: "Plastering" }, location: { en: "Nashik" }, salary: 800, employer: acme._id, companyName: "Acme Builders", status: "closed" });
  const job3 = await M.Job.create({ jobTitle: { en: "False ceiling" }, location: { en: "Pune" }, salary: 1000, employer: zen._id, companyName: "Zen Interiors" });
  await M.Application.create([
    { job: job1._id, employer: acme._id, worker: asha._id, status: "completed", rating: 5, employerRating: 4, employerReview: "Paid on time", employerRatedAt: new Date(), completedAt: new Date() },
    { job: job2._id, employer: acme._id, worker: ravi._id, status: "arrived" },
    { job: job1._id, employer: acme._id, worker: ravi._id, status: "pending" },
    { job: job3._id, employer: zen._id, worker: asha._id, status: "pending" },
  ]);
  return { acme, zen, idle };
}

test("employer endpoints require an admin session", { skip }, async () => {
  const { acme } = await seed();
  assert.equal((await fetch(base + BASE)).status, 401);
  assert.equal((await fetch(`${base}${BASE}/${acme._id}`)).status, 401);
});

test("employer tokens cannot reach the admin employer API", { skip }, async () => {
  const { acme } = await seed();
  const { signEmployerToken } = await import("../src/utils/token.js");
  const token = signEmployerToken(acme);
  const res = await fetch(base + BASE, { headers: { Authorization: `Bearer ${token}`, Cookie: `hm_admin_at=${token}` } });
  assert.equal(res.status, 401);
});

test("staff admin needs users.view; Super Admin always passes", { skip }, async () => {
  const bcrypt = (await import("bcryptjs")).default;
  await M.Admin.create({ name: "Staff", email: "staff@example.com", accountType: "staff_admin", passwordHash: await bcrypt.hash(PASSWORD, 4) });
  const s: any = browser();
  await s.call("POST", "/api/admin/auth/login", { body: { email: "staff@example.com", password: PASSWORD } });
  assert.equal((await s.call("GET", BASE)).status, 403);
  await M.Admin.updateOne({ email: "staff@example.com" }, { $set: { permissions: ["users.view"] } });
  assert.equal((await s.call("GET", BASE)).status, 200);
  assert.equal((await ((await signInSuper()) as any).call("GET", BASE)).status, 200);
});

test("list returns real employers with counts and never the password", { skip }, async () => {
  await seed();
  const b: any = await signInSuper();
  const { status, data } = await b.call("GET", `${BASE}?sort=name`);
  assert.equal(status, 200);
  assert.equal(data.pagination.total, 3);
  assert.deepEqual(data.employers.map((e) => e.companyName), ["Acme Builders", "Idle Co", "Zen Interiors"]);
  const acme = data.employers[0];
  assert.equal(acme.jobCount, 2);
  assert.equal(acme.activeJobs, 1);
  assert.equal(acme.applicationCount, 3);
  assert.equal(acme.completedWork, 1);
  assert.equal(data.employers[1].jobCount, 0);
  assert.ok(!JSON.stringify(data).includes("secret-hash"));
  assert.ok(!("password" in acme));
});

test("search, job-activity filter, date filter and pagination", { skip }, async () => {
  await seed();
  const b: any = await signInSuper();
  const names = async (qs) => (await b.call("GET", `${BASE}?${qs}&sort=name`)).data.employers.map((e) => e.companyName);
  assert.deepEqual(await names("search=zen"), ["Zen Interiors"]);
  assert.deepEqual(await names("search=idle@example"), ["Idle Co"]);
  assert.deepEqual(await names("search=.*"), []);
  assert.deepEqual(await names("jobActivity=with_jobs"), ["Acme Builders", "Zen Interiors"]);
  assert.deepEqual(await names("jobActivity=no_jobs"), ["Idle Co"]);
  assert.deepEqual(await names("registeredFrom=2999-01-01"), []);
  assert.equal((await names("registeredFrom=2000-01-01&registeredTo=2999-01-01")).length, 3);
  const p2 = (await b.call("GET", `${BASE}?limit=2&page=2&sort=name`)).data;
  assert.equal(p2.employers.length, 1);
  assert.equal(p2.pagination.totalPages, 2);
  assert.equal((await b.call("GET", `${BASE}?limit=100000`)).data.pagination.limit, 50);
});

test("detail returns company info, jobs, applications, completed work and reviews", { skip }, async () => {
  const { acme } = await seed();
  const b: any = await signInSuper();
  const { status, data } = await b.call("GET", `${BASE}/${acme._id}`);
  assert.equal(status, 200);
  assert.equal(data.employer.companyName, "Acme Builders");
  assert.equal(data.employer.email, "acme@example.com");
  assert.deepEqual(data.employer.contactInfos, ["9111111111"]);
  assert.deepEqual(data.employer.cities, ["Nashik"]);
  assert.ok(data.employer.registeredAt);
  assert.equal(data.stats.totalJobs, 2);
  assert.equal(data.stats.jobsByStatus.active, 1);
  assert.equal(data.stats.totalApplications, 3);
  assert.equal(data.stats.activeWork, 1);
  assert.equal(data.stats.completedWork, 1);
  assert.deepEqual(data.stats.rating, { average: 4, count: 1 });
  assert.equal(data.jobs.length, 2);
  assert.equal(data.jobs.find((j) => j.title === "Wall painting").applicationCount, 2);
  assert.equal(data.applications.length, 3);
  assert.equal(data.completedWork.length, 1);
  assert.equal(data.completedWork[0].workerName, "Asha Patil");
  assert.equal(data.reviews.length, 1);
  assert.equal(data.reviews[0].review, "Paid on time");
  assert.ok(!JSON.stringify(data).includes("secret-hash"));
});

test("an employer with no activity returns empty sections", { skip }, async () => {
  const { idle } = await seed();
  const b: any = await signInSuper();
  const { status, data } = await b.call("GET", `${BASE}/${idle._id}`);
  assert.equal(status, 200);
  assert.deepEqual(data.stats.rating, { average: 0, count: 0 });
  assert.deepEqual([data.jobs, data.applications, data.completedWork, data.reviews], [[], [], [], []]);
});

test("detail: unknown and malformed ids give 404", { skip }, async () => {
  const b: any = await signInSuper();
  assert.equal((await b.call("GET", `${BASE}/64b7f0f0f0f0f0f0f0f0f0f0`)).status, 404);
  assert.equal((await b.call("GET", `${BASE}/not-an-id`)).status, 404);
});

test("no write endpoints exist for employers", { skip }, async () => {
  const { acme } = await seed();
  const b: any = await signInSuper();
  for (const [method, path] of [["POST", BASE], ["PATCH", `${BASE}/${acme._id}`], ["DELETE", `${BASE}/${acme._id}`]]) {
    const res = await b.call(method, path, { body: {} });
    assert.ok([404, 405].includes(res.status), `${method} ${path} -> ${res.status}`);
  }
  assert.equal(await M.Employer.countDocuments(), 3);
});
