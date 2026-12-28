// Needs a disposable MongoDB:  MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-applications-test npm test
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

const BASE = "/api/admin/applications";

async function seed() {
  const acme = await M.Employer.create({ companyName: "Acme Builders", email: "acme@example.com", password: "secret-hash" });
  const zen = await M.Employer.create({ companyName: "Zen Interiors", email: "zen@example.com", password: "secret-hash" });
  const asha = await M.Worker.create({ name: "Asha Patil", phone: "9000000001", skills: "Painting, Putty", location: "Nashik", otp: "123456" });
  const ravi = await M.Worker.create({ name: "Ravi Jadhav", phone: "9000000002" });
  const lang = (en) => ({ en, hi: en, mr: en });
  const wall = await M.Job.create({
    jobTitle: lang("Wall painting"), description: lang("Paint rooms"), skills: lang("Painting"), location: lang("Nashik Road"),
    salary: 900, salaryUnit: "day", jobType: "one_day", category: "Painting", vacancies: 3, filledPositions: 1,
    employer: acme._id, companyName: "Acme Builders", contactInfo: "9111111111", city: "Nashik", status: "active",
  });
  const ceiling = await M.Job.create({
    jobTitle: lang("False ceiling"), description: lang("Install"), skills: lang("Carpentry"), location: lang("Pune"),
    salary: 1500, jobType: "full_time", category: "Interiors", employer: zen._id, companyName: "Zen Interiors", status: "completed",
  });
  const day = (n) => new Date(Date.UTC(2026, 0, n, 10));
  const done = await M.Application.create({
    job: wall._id, employer: acme._id, worker: asha._id, status: "completed", isCompleted: true,
    applicantName: "Asha P", applicantContact: "9000000001", message: "Available all week",
    rating: 4, review: "Neat work", ratedAt: day(9), employerRating: 5, employerReview: "Paid on time", employerRatedAt: day(10),
    completedAt: day(8), completionRequestedAt: day(7), locationConsent: true, locationConsentAt: day(3),
    liveLocation: { lat: 19.9975, lng: 73.7898, accuracy: 5, recordedAt: day(4), updatedAt: day(4) },
    timeline: [
      { event: "submitted", by: "worker", at: day(1) },
      { event: "accepted", by: "employer", at: day(2) },
      { event: "confirmed", by: "worker", at: day(3) },
      { event: "arrived", by: "worker", at: day(4) },
      { event: "completion_requested", by: "worker", at: day(7) },
      { event: "completed", by: "employer", at: day(8), note: "Looks good" },
    ],
  });
  const pending = await M.Application.create({ job: wall._id, employer: acme._id, worker: ravi._id, status: "pending" });
  const cancelled = await M.Application.create({
    job: ceiling._id, employer: zen._id, worker: asha._id, status: "cancelled", cancellationReason: "Plans changed",
    timeline: [
      { event: "submitted", by: "worker", at: day(2) },
      { event: "cancelled", by: "worker", at: day(3), note: "Plans changed" },
    ],
  });
  await M.Application.collection.updateOne({ _id: done._id }, { $set: { createdAt: day(1) } });
  await M.Application.collection.updateOne({ _id: pending._id }, { $set: { createdAt: day(5) } });
  await M.Application.collection.updateOne({ _id: cancelled._id }, { $set: { createdAt: day(20) } });
  return { acme, zen, asha, ravi, wall, ceiling, done, pending, cancelled };
}

const ids = async (b, qs) => (await b.call("GET", `${BASE}?${qs}`)).data.applications.map((a) => a.id);

test("application endpoints require an admin session", { skip }, async () => {
  const { done } = await seed();
  assert.equal((await fetch(base + BASE)).status, 401);
  assert.equal((await fetch(`${base}${BASE}/${done._id}`)).status, 401);
});

test("employer and worker tokens cannot reach the admin application API", { skip }, async () => {
  const { acme, asha } = await seed();
  const { signEmployerToken, signWorkerToken } = await import("../src/utils/token.js");
  for (const token of [signEmployerToken(acme), signWorkerToken(asha)]) {
    const res = await fetch(base + BASE, { headers: { Authorization: `Bearer ${token}`, Cookie: `hm_admin_at=${token}` } });
    assert.equal(res.status, 401);
  }
});

test("staff admin needs applications.view (users.view / jobs.view are not enough); Super Admin always passes", { skip }, async () => {
  const bcrypt = (await import("bcryptjs")).default;
  await M.Admin.create({ name: "Staff", email: "staff@example.com", accountType: "staff_admin", passwordHash: await bcrypt.hash(PASSWORD, 4) });
  const s: any = browser();
  await s.call("POST", "/api/admin/auth/login", { body: { email: "staff@example.com", password: PASSWORD } });
  assert.equal((await s.call("GET", BASE)).status, 403);
  await M.Admin.updateOne({ email: "staff@example.com" }, { $set: { permissions: ["users.view", "jobs.view"] } });
  assert.equal((await s.call("GET", BASE)).status, 403);
  await M.Admin.updateOne({ email: "staff@example.com" }, { $set: { permissions: ["applications.view"] } });
  assert.equal((await s.call("GET", BASE)).status, 200);
  assert.equal((await ((await signInSuper()) as any).call("GET", BASE)).status, 200);
});

test("list returns real applications with job, worker and employer and no private fields", { skip }, async () => {
  const { done } = await seed();
  const b: any = await signInSuper();
  const { status, data } = await b.call("GET", BASE);
  assert.equal(status, 200);
  assert.equal(data.pagination.total, 3);
  assert.deepEqual(data.applications.map((a) => a.status), ["cancelled", "pending", "completed"]); // newest first
  const row = data.applications.find((a) => a.id === String(done._id));
  assert.equal(row.job.title, "Wall painting");
  assert.equal(row.worker.name, "Asha Patil");
  assert.equal(row.employer.companyName, "Acme Builders");
  assert.equal(row.rating, 4);
  assert.equal(row.employerRating, 5);
  const raw = JSON.stringify(data);
  for (const secret of ["9000000001", "9111111111", "secret-hash", "Available all week", "123456", "73.7898"])
    assert.ok(!raw.includes(secret), `leaked ${secret}`);
});

test("search covers worker, employer, job, applicant and application id; filters; sorting; pagination", { skip }, async () => {
  const { acme, ravi, wall, done, pending, cancelled } = await seed();
  const b: any = await signInSuper();
  const st = async (qs) => (await b.call("GET", `${BASE}?${qs}`)).data.applications.map((a) => a.status).sort();
  assert.deepEqual(await st("search=ravi"), ["pending"]); // worker name
  assert.deepEqual(await st("search=9000000002"), ["pending"]); // worker phone
  assert.deepEqual(await st("search=zen"), ["cancelled"]); // employer name
  assert.deepEqual(await st("search=acme@example"), ["completed", "pending"]); // employer email
  assert.deepEqual(await st("search=ceiling"), ["cancelled"]); // job title
  assert.deepEqual(await st("search=Asha%20P"), ["cancelled", "completed"]); // worker name (Asha has two applications)
  await M.Application.updateOne({ _id: pending._id }, { $set: { applicantName: "Ganesh Walkin" } });
  assert.deepEqual(await st("search=walkin"), ["pending"]); // applicant name typed on the application itself
  assert.deepEqual(await st("search=.*"), []); // regex is escaped
  assert.deepEqual(await ids(b, `search=${pending._id}`), [String(pending._id)]); // application id
  assert.deepEqual(await st("status=pending"), ["pending"]);
  assert.deepEqual(await st("status=bogus"), ["cancelled", "completed", "pending"]); // ignored
  assert.deepEqual(await st(`jobId=${wall._id}`), ["completed", "pending"]);
  assert.deepEqual(await st(`employerId=${acme._id}`), ["completed", "pending"]);
  assert.deepEqual(await st(`workerId=${ravi._id}`), ["pending"]);
  assert.deepEqual(await st("reviews=rated"), ["completed"]);
  assert.deepEqual(await st("reviews=unrated"), ["cancelled", "pending"]);
  assert.deepEqual(await st("appliedFrom=2026-01-04&appliedTo=2026-01-06"), ["pending"]);
  assert.deepEqual(await st("appliedFrom=2999-01-01"), []);
  assert.deepEqual(await ids(b, "sort=oldest"), [done._id, pending._id, cancelled._id].map(String));
  const p2 = (await b.call("GET", `${BASE}?limit=2&page=2`)).data;
  assert.equal(p2.applications.length, 1);
  assert.equal(p2.pagination.totalPages, 2);
  assert.equal((await b.call("GET", `${BASE}?limit=100000`)).data.pagination.limit, 50);
});

test("an application whose worker, job or employer was deleted still lists and opens", { skip }, async () => {
  const { pending, ravi, wall } = await seed();
  await M.Worker.deleteOne({ _id: ravi._id });
  await M.Job.deleteOne({ _id: wall._id });
  const b: any = await signInSuper();
  const row = (await b.call("GET", `${BASE}?status=pending`)).data.applications[0];
  assert.equal(row.job.title, "");
  assert.ok(row.job.id);
  const detail = await b.call("GET", `${BASE}/${pending._id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.worker.exists, false);
  assert.equal(detail.data.job.exists, false);
});

test("detail returns application, worker, employer, job, complete timeline and both reviews", { skip }, async () => {
  const { done } = await seed();
  const b: any = await signInSuper();
  const { status, data } = await b.call("GET", `${BASE}/${done._id}`);
  assert.equal(status, 200);
  assert.equal(data.application.status, "completed");
  assert.equal(data.application.message, "Available all week");
  assert.equal(data.application.locationConsent.given, true);
  assert.deepEqual(data.timeline.map((t) => t.event), ["submitted", "accepted", "confirmed", "arrived", "completion_requested", "completed"]);
  assert.equal(data.timeline[5].note, "Looks good");
  assert.equal(data.timeline[1].by, "employer");
  assert.equal(data.worker.name, "Asha Patil");
  assert.equal(data.worker.phone, "9000000001"); // admins may see the worker phone (as in Worker management)
  assert.deepEqual(data.worker.skills, ["Painting", "Putty"]);
  assert.equal(data.employer.companyName, "Acme Builders");
  assert.equal(data.employer.email, "acme@example.com");
  assert.equal(data.job.title, "Wall painting");
  assert.equal(data.job.salary, 900);
  assert.equal(data.job.status, "active");
  assert.equal(data.job.vacancies, 3);
  assert.equal(data.reviews.ofWorker.rating, 4);
  assert.equal(data.reviews.ofWorker.review, "Neat work");
  assert.equal(data.reviews.ofEmployer.rating, 5);
  assert.equal(data.reviews.ofEmployer.review, "Paid on time");
  const raw = JSON.stringify(data);
  for (const secret of ["secret-hash", "123456", "73.7898", "liveLocation", "9111111111"])
    assert.ok(!raw.includes(secret), `leaked ${secret}`);
});

test("detail: no reviews, cancelled reason, and a record with no stored timeline", { skip }, async () => {
  const { pending, cancelled } = await seed();
  const b: any = await signInSuper();
  const p = (await b.call("GET", `${BASE}/${pending._id}`)).data;
  assert.equal(p.reviews.ofWorker, null);
  assert.equal(p.reviews.ofEmployer, null);
  await M.Application.collection.updateOne({ _id: pending._id }, { $set: { timeline: [] } });
  const legacy = (await b.call("GET", `${BASE}/${pending._id}`)).data;
  assert.equal(legacy.timeline.length, 1);
  assert.equal(legacy.timeline[0].derived, true);
  const c = (await b.call("GET", `${BASE}/${cancelled._id}`)).data;
  assert.equal(c.application.cancellationReason, "Plans changed");
  assert.equal(c.timeline.at(-1).event, "cancelled");
});

test("detail: unknown and malformed ids give 404", { skip }, async () => {
  const b: any = await signInSuper();
  assert.equal((await b.call("GET", `${BASE}/64b7f0f0f0f0f0f0f0f0f0f0`)).status, 404);
  assert.equal((await b.call("GET", `${BASE}/not-an-id`)).status, 404);
});

test("READ-ONLY: no write endpoints exist and viewing changes nothing at all", { skip }, async () => {
  const { done, pending, wall, asha } = await seed();
  const b: any = await signInSuper();
  const snapshot = async () =>
    JSON.stringify([
      await M.Application.find().sort({ _id: 1 }).lean(),
      await M.Job.find().select("-photos").sort({ _id: 1 }).lean(),
      await M.Worker.find().sort({ _id: 1 }).lean(),
    ]);
  const before = await snapshot();
  await b.call("GET", BASE);
  await b.call("GET", `${BASE}?search=asha&reviews=rated&sort=updated`);
  await b.call("GET", `${BASE}/${done._id}`);
  for (const [method, path] of [
    ["POST", BASE],
    ["PATCH", `${BASE}/${pending._id}`],
    ["PUT", `${BASE}/${pending._id}`],
    ["DELETE", `${BASE}/${pending._id}`],
    ["POST", `${BASE}/${pending._id}/accept`],
    ["POST", `${BASE}/${pending._id}/reject`],
    ["POST", `${BASE}/${pending._id}/cancel`],
  ]) {
    const res = await b.call(method, path, { body: { status: "accepted" } });
    assert.ok([404, 405].includes(res.status), `${method} ${path} -> ${res.status}`);
  }
  assert.equal(await snapshot(), before);
  assert.equal((await M.Application.findById(pending._id)).status, "pending");
  assert.equal(await M.Application.countDocuments(), 3);
  assert.equal((await M.Job.findById(wall._id)).filledPositions, 1);
  assert.equal((await M.Worker.findById(asha._id)).rating, 0);
});
