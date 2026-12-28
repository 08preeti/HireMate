// Needs a disposable MongoDB:  MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-jobs-test npm test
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

const BASE = "/api/admin/jobs";

async function seed() {
  const acme = await M.Employer.create({ companyName: "Acme Builders", email: "acme@example.com", password: "secret-hash" });
  const zen = await M.Employer.create({ companyName: "Zen Interiors", email: "zen@example.com", password: "secret-hash" });
  const asha = await M.Worker.create({ name: "Asha Patil", phone: "9000000001" });
  const ravi = await M.Worker.create({ name: "Ravi Jadhav", phone: "9000000002" });
  const lang = (en) => ({ en, hi: en, mr: en });
  const wall = await M.Job.create({
    jobTitle: lang("Wall painting"), description: lang("Paint three rooms"), skills: lang("Painting, Putty"),
    location: lang("Nashik Road"), salary: 900, salaryUnit: "day", jobType: "one_day", category: "Painting",
    vacancies: 3, filledPositions: 1, employer: acme._id, companyName: "Acme Builders", contactInfo: "9111111111",
    city: "Nashik", status: "active", photoCount: 1, photos: [{ contentType: "image/png", data: Buffer.from("PNGDATA") }],
  });
  const plaster = await M.Job.create({
    jobTitle: lang("Plastering"), description: lang("Plaster walls"), skills: lang("Plastering"),
    location: lang("Pune"), salary: 800, jobType: "contract", category: "Masonry", employer: acme._id,
    companyName: "Acme Builders", status: "closed",
  });
  const ceiling = await M.Job.create({
    jobTitle: lang("False ceiling"), description: lang("Install ceiling"), skills: lang("Carpentry"),
    location: lang("Nashik"), salary: 1500, jobType: "full_time", category: "Interiors", employer: zen._id,
    companyName: "Zen Interiors", status: "completed",
  });
  await M.Application.create([
    { job: wall._id, employer: acme._id, worker: asha._id, status: "completed" },
    { job: wall._id, employer: acme._id, worker: ravi._id, status: "pending" },
    { job: ceiling._id, employer: zen._id, worker: asha._id, status: "confirmed" },
  ]);
  return { acme, zen, wall, plaster, ceiling };
}

test("job endpoints require an admin session", { skip }, async () => {
  const { wall } = await seed();
  assert.equal((await fetch(base + BASE)).status, 401);
  assert.equal((await fetch(`${base}${BASE}/filters`)).status, 401);
  assert.equal((await fetch(`${base}${BASE}/${wall._id}`)).status, 401);
});

test("employer tokens cannot reach the admin job API", { skip }, async () => {
  const { acme } = await seed();
  const { signEmployerToken } = await import("../src/utils/token.js");
  const token = signEmployerToken(acme);
  const res = await fetch(base + BASE, { headers: { Authorization: `Bearer ${token}`, Cookie: `hm_admin_at=${token}` } });
  assert.equal(res.status, 401);
});

test("staff admin needs jobs.view (users.view is not enough); Super Admin always passes", { skip }, async () => {
  const bcrypt = (await import("bcryptjs")).default;
  await M.Admin.create({ name: "Staff", email: "staff@example.com", accountType: "staff_admin", passwordHash: await bcrypt.hash(PASSWORD, 4) });
  const s: any = browser();
  await s.call("POST", "/api/admin/auth/login", { body: { email: "staff@example.com", password: PASSWORD } });
  assert.equal((await s.call("GET", BASE)).status, 403);
  await M.Admin.updateOne({ email: "staff@example.com" }, { $set: { permissions: ["users.view"] } });
  assert.equal((await s.call("GET", BASE)).status, 403);
  await M.Admin.updateOne({ email: "staff@example.com" }, { $set: { permissions: ["jobs.view"] } });
  assert.equal((await s.call("GET", BASE)).status, 200);
  assert.equal((await ((await signInSuper()) as any).call("GET", BASE)).status, 200);
});

test("list returns real jobs with employer, counts and no photo bytes or contact numbers", { skip }, async () => {
  await seed();
  const b: any = await signInSuper();
  const { status, data } = await b.call("GET", `${BASE}?sort=title`);
  assert.equal(status, 200);
  assert.equal(data.pagination.total, 3);
  assert.deepEqual(data.jobs.map((j) => j.title), ["False ceiling", "Plastering", "Wall painting"]);
  const wall = data.jobs.find((j) => j.title === "Wall painting");
  assert.equal(wall.employer.companyName, "Acme Builders");
  assert.equal(wall.category, "Painting");
  assert.equal(wall.salary, 900);
  assert.equal(wall.salaryUnit, "day");
  assert.equal(wall.jobType, "one_day");
  assert.equal(wall.vacancies, 3);
  assert.equal(wall.filledPositions, 1);
  assert.equal(wall.status, "active");
  assert.equal(wall.applicationCount, 2);
  const raw = JSON.stringify(data);
  assert.ok(!raw.includes("9111111111"));
  assert.ok(!raw.includes("PNGDATA"));
  assert.ok(!raw.includes("secret-hash"));
});

test("search, status/type/category/employer/date filters, sorting and pagination", { skip }, async () => {
  const { acme } = await seed();
  const b: any = await signInSuper();
  const titles = async (qs) => (await b.call("GET", `${BASE}?${qs}&sort=title`)).data.jobs.map((j) => j.title);
  assert.deepEqual(await titles("search=ceiling"), ["False ceiling"]);
  assert.deepEqual(await titles("search=zen"), ["False ceiling"]); // employer name
  assert.deepEqual(await titles("search=acme@example"), ["Plastering", "Wall painting"]); // employer email
  assert.deepEqual(await titles("search=putty"), ["Wall painting"]); // skills
  assert.deepEqual(await titles("search=.*"), []); // regex is escaped
  assert.deepEqual(await titles("status=closed"), ["Plastering"]);
  assert.deepEqual(await titles("status=completed"), ["False ceiling"]);
  assert.deepEqual(await titles("status=bogus"), ["False ceiling", "Plastering", "Wall painting"]); // ignored
  assert.deepEqual(await titles("jobType=contract"), ["Plastering"]);
  assert.deepEqual(await titles("category=painting"), ["Wall painting"]);
  assert.deepEqual(await titles(`employerId=${acme._id}`), ["Plastering", "Wall painting"]);
  assert.deepEqual(await titles("postedFrom=2999-01-01"), []);
  assert.equal((await titles("postedFrom=2000-01-01&postedTo=2999-01-01")).length, 3);
  const high = (await b.call("GET", `${BASE}?sort=salary_high`)).data.jobs.map((j) => j.salary);
  assert.deepEqual(high, [1500, 900, 800]);
  const p2 = (await b.call("GET", `${BASE}?limit=2&page=2&sort=title`)).data;
  assert.equal(p2.jobs.length, 1);
  assert.equal(p2.pagination.totalPages, 2);
  assert.equal((await b.call("GET", `${BASE}?limit=100000`)).data.pagination.limit, 50);
});

test("filter options list the real categories", { skip }, async () => {
  await seed();
  const b: any = await signInSuper();
  const { status, data } = await b.call("GET", `${BASE}/filters`);
  assert.equal(status, 200);
  assert.deepEqual(data.categories, ["Interiors", "Masonry", "Painting"]);
});

test("detail returns job fields, employer information, lifecycle status and application counts", { skip }, async () => {
  const { wall } = await seed();
  const b: any = await signInSuper();
  const { status, data } = await b.call("GET", `${BASE}/${wall._id}`);
  assert.equal(status, 200);
  assert.equal(data.job.title, "Wall painting");
  assert.equal(data.job.description, "Paint three rooms");
  assert.deepEqual(data.job.skillList, ["Painting", "Putty"]);
  assert.equal(data.job.category, "Painting");
  assert.equal(data.job.jobType, "one_day");
  assert.equal(data.job.location.label, "Nashik Road");
  assert.equal(data.job.pay.salary, 900);
  assert.deepEqual(data.job.positions, { vacancies: 3, filled: 1, available: 2 });
  assert.equal(data.job.lifecycle.status, "active");
  assert.equal(data.job.photoCount, 1);
  assert.equal(data.job.contactInfo, "9111111111"); // admins may see the job contact
  assert.equal(data.employer.companyName, "Acme Builders");
  assert.equal(data.employer.email, "acme@example.com");
  assert.equal(data.employer.totalJobs, 2);
  assert.equal(data.employer.exists, true);
  assert.equal(data.applications.total, 2);
  assert.equal(data.applications.pending, 1);
  assert.equal(data.applications.completed, 1);
  const raw = JSON.stringify(data);
  assert.ok(!raw.includes("PNGDATA"));
  assert.ok(!raw.includes("secret-hash"));
});

test("detail: unknown and malformed ids give 404", { skip }, async () => {
  const b: any = await signInSuper();
  assert.equal((await b.call("GET", `${BASE}/64b7f0f0f0f0f0f0f0f0f0f0`)).status, 404);
  assert.equal((await b.call("GET", `${BASE}/not-an-id`)).status, 404);
});

test("no write endpoints exist and viewing never changes a job's status", { skip }, async () => {
  const { wall } = await seed();
  const b: any = await signInSuper();
  await b.call("GET", `${BASE}/${wall._id}`);
  for (const [method, path] of [["POST", BASE], ["PATCH", `${BASE}/${wall._id}`], ["PUT", `${BASE}/${wall._id}`], ["DELETE", `${BASE}/${wall._id}`]]) {
    const res = await b.call(method, path, { body: { status: "closed" } });
    assert.ok([404, 405].includes(res.status), `${method} ${path} -> ${res.status}`);
  }
  assert.equal(await M.Job.countDocuments(), 3);
  assert.equal((await M.Job.findById(wall._id)).status, "active");
});
