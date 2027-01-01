import test, { before, after } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://localhost/unused";
process.env.JWT_SECRET ||= "test-secret";

// These tests run the REAL middleware and auth services. Only the Mongoose
// model query methods are replaced by a small in-memory store, so they need no
// database and run with plain `npm test`.

const { default: mongoose } = await import("mongoose");
const { default: Worker } = await import("../src/models/Worker.js");
const { default: Employer } = await import("../src/models/Employer.js");
const { authenticate } = await import("../src/middleware/authenticate.js");
const { requireRole } = await import("../src/middleware/requireRole.js");
const { signWorkerToken, signEmployerToken } =
  await import("../src/utils/token.js");
const { sendWorkerOtp, verifyWorkerOtp, registerWorker } =
  await import("../src/services/workerAuthService.js");
const { loginEmployer } =
  await import("../src/services/employerAuthService.js");
const { isAccountBlocked, ACCOUNT_SUSPENDED } =
  await import("../src/utils/accountStatus.js");
const { sendError } = await import("../src/utils/httpError.js");
const { default: bcrypt } = await import("bcryptjs");

// ── in-memory model store ────────────────────────────────────────────────────
const workers = new Map();
const employers = new Map();
const patched = [];

function patch(Model, name, impl) {
  patched.push([Model, name, Model[name]]);
  Model[name] = impl;
}

function makeDoc(fields) {
  const doc = { _id: new mongoose.Types.ObjectId(), ...fields };
  Object.defineProperty(doc, "toObject", {
    value: () => ({ ...doc }),
    enumerable: false,
  });
  return doc;
}

const matches = (doc, filter) =>
  Object.entries(filter).every(([key, value]) =>
    key === "_id" ? String(doc._id) === String(value) : doc[key] === value,
  );

function applyUpdate(doc, update) {
  for (const [key, value] of Object.entries(update)) {
    if (key === "$inc")
      for (const [field, by] of Object.entries(value))
        doc[field] = (doc[field] ?? 0) + by;
    else doc[key] = value;
  }
}

before(() => {
  const findIn = (store, filter) =>
    [...store.values()].find((doc) => matches(doc, filter)) ?? null;

  patch(Worker, "findById", (id) => ({
    select: async () => workers.get(String(id)) ?? null,
  }));
  patch(Worker, "findOne", async (filter) => findIn(workers, filter));
  patch(Worker, "updateOne", async (filter, update) => {
    const doc = findIn(workers, filter);
    if (doc) applyUpdate(doc, update);
  });
  patch(Worker, "findByIdAndUpdate", async (id, update) => {
    const doc = workers.get(String(id));
    if (doc) applyUpdate(doc, update);
    return doc ?? null;
  });
  patch(
    Worker,
    "findOneAndUpdate",
    async (filter, update, options: any = {}) => {
      let doc = findIn(workers, filter);
      if (!doc && options.upsert) {
        doc = makeDoc({ ...filter });
        workers.set(String(doc._id), doc);
      }
      if (doc) applyUpdate(doc, update);
      return doc;
    },
  );

  patch(Employer, "findById", (id) => ({
    select: async () => employers.get(String(id)) ?? null,
  }));
  patch(Employer, "findOne", (filter) => ({
    collation: async () => findIn(employers, filter),
  }));
});

after(() => {
  for (const [Model, name, original] of patched.reverse())
    Model[name] = original;
});

// ── helpers ──────────────────────────────────────────────────────────────────
let counter = 0;
const nextPhone = () => `98${String(10000000 + counter++)}`;

function addWorker(fields = {}) {
  const doc = makeDoc({
    name: "Test Worker",
    phone: nextPhone(),
    skills: "Mason",
    ...fields,
  });
  workers.set(String(doc._id), doc);
  return doc;
}

async function addEmployer(fields = {}, password = "Correct#Pass1") {
  const doc = makeDoc({
    companyName: "Test Co",
    email: `owner${counter++}@example.test`,
    password: await bcrypt.hash(password, 4),
    ...fields,
  });
  employers.set(String(doc._id), doc);
  return doc;
}

const fakeRes = () => {
  const res: any = { code: 200, body: undefined };
  res.status = (c) => ((res.code = c), res);
  res.json = (b) => ((res.body = b), res);
  return res;
};

/** Runs the real `authenticate` (and optional role guard) like Express would. */
async function callApi(token, ...guards) {
  const req = { headers: token ? { authorization: `Bearer ${token}` } : {} };
  const res = fakeRes();
  let reached = true;
  for (const step of [authenticate, ...guards]) {
    let advanced = false;
    await step(req, res, () => (advanced = true));
    if (!advanced) {
      reached = false;
      break;
    }
  }
  return { res, req, reached };
}

const SUSPENDED_FIELDS = {
  status: "suspended",
  suspensionReason: "Repeated fake job postings",
  suspendedAt: new Date("2026-12-01T10:00:00Z"),
};

// ── status helper ────────────────────────────────────────────────────────────
test("legacy records without a status are active; suspended/disabled are blocked", () => {
  for (const legacy of [
    {},
    { status: undefined },
    { status: null },
    { status: "" },
    null,
    undefined,
  ])
    assert.equal(isAccountBlocked(legacy), false, JSON.stringify(legacy));
  assert.equal(isAccountBlocked({ status: "active" }), false);
  assert.equal(isAccountBlocked({ status: "ACTIVE" }), false);
  assert.equal(isAccountBlocked({ status: "suspended" }), true);
  assert.equal(isAccountBlocked({ status: "disabled" }), true);
  assert.equal(isAccountBlocked({ status: "something-new" }), true);
});

// ── authenticate middleware ──────────────────────────────────────────────────
test("worker with no status field (old record) is still allowed", async () => {
  const worker = addWorker();
  assert.equal("status" in worker, false);
  const { res, reached, req }: any = await callApi(signWorkerToken(worker));
  assert.equal(reached, true);
  assert.equal(res.code, 200);
  assert.equal(req.auth.role, "worker");
});

test("suspended worker token gets 403 ACCOUNT_SUSPENDED with the reason", async () => {
  const worker = addWorker(SUSPENDED_FIELDS);
  const { res, reached } = await callApi(signWorkerToken(worker));
  assert.equal(reached, false);
  assert.equal(res.code, 403);
  assert.equal(res.body.code, ACCOUNT_SUSPENDED);
  assert.equal(res.body.reason, "Repeated fake job postings");
  assert.equal(res.body.role, "worker");
  assert.match(res.body.message, /suspended/i);
});

test("suspended employer API call is blocked with 403 ACCOUNT_SUSPENDED", async () => {
  const employer = await addEmployer(SUSPENDED_FIELDS);
  const { res, reached } = await callApi(
    signEmployerToken(employer),
    requireRole("employer"),
  );
  assert.equal(reached, false);
  assert.equal(res.code, 403);
  assert.equal(res.body.code, ACCOUNT_SUSPENDED);
  assert.equal(res.body.reason, "Repeated fake job postings");
  assert.equal(res.body.role, "employer");
});

test("a 'disabled' status is blocked the same way", async () => {
  const employer = await addEmployer({ status: "disabled" });
  const { res } = await callApi(signEmployerToken(employer));
  assert.equal(res.code, 403);
  assert.equal(res.body.code, ACCOUNT_SUSPENDED);
  assert.equal(res.body.reason, "");
});

test("invalid token and unknown account keep their old 401 behaviour", async () => {
  assert.equal((await callApi("not-a-jwt")).res.code, 401);
  assert.equal((await callApi(null)).res.code, 401);
  const ghost = makeDoc({ phone: nextPhone() }); // never stored
  const { res } = await callApi(signWorkerToken(ghost));
  assert.equal(res.code, 401);
  assert.equal(res.body.message, "Account not found");
});

test("admin suspend takes effect on the very next request with the SAME token; reactivate restores it", async () => {
  const employer = await addEmployer();
  const token = signEmployerToken(employer);

  assert.equal((await callApi(token)).res.code, 200);

  // what adminPortalEmployerService.suspendEmployer writes
  Object.assign(employer, SUSPENDED_FIELDS);
  const blocked = await callApi(token);
  assert.equal(blocked.res.code, 403);
  assert.equal(blocked.res.body.code, ACCOUNT_SUSPENDED);

  // what reactivateEmployer writes
  Object.assign(employer, {
    status: "active",
    suspensionReason: "",
    suspendedAt: undefined,
  });
  const back = await callApi(token);
  assert.equal(back.reached, true);
  assert.equal(back.res.code, 200);
});

test("same immediate block and restore for a worker token", async () => {
  const worker = addWorker();
  const token = signWorkerToken(worker);
  assert.equal((await callApi(token)).res.code, 200);

  Object.assign(worker, SUSPENDED_FIELDS);
  assert.equal((await callApi(token)).res.code, 403);

  Object.assign(worker, { status: "active", suspensionReason: "" });
  assert.equal((await callApi(token)).res.code, 200);
});

// ── worker OTP login ─────────────────────────────────────────────────────────
const OTP = "123456";
const withOtp = (extra = {}) => ({
  otp: OTP,
  otpExpires: new Date(Date.now() + 60_000),
  otpAttempts: 0,
  ...extra,
});

test("suspended worker is blocked at OTP verify with a clear message and no token", async () => {
  const worker = addWorker(withOtp(SUSPENDED_FIELDS));
  await assert.rejects(
    () => verifyWorkerOtp({ phone: worker.phone, otp: OTP } as any),
    (err: any) =>
      err.status === 403 &&
      err.extra.code === ACCOUNT_SUSPENDED &&
      err.extra.reason === "Repeated fake job postings" &&
      /suspended/i.test(err.message),
  );
  assert.equal(worker.otp, null, "the used OTP must not stay valid");
});

test("a wrong OTP never reveals the suspension to someone who does not own the phone", async () => {
  const worker = addWorker(withOtp(SUSPENDED_FIELDS));
  await assert.rejects(
    () => verifyWorkerOtp({ phone: worker.phone, otp: "000000" } as any),
    (err: any) => err.status === 400 && !err.extra?.code,
  );
});

test("send-otp answers the same for suspended and active numbers (no status leak)", async () => {
  const active = addWorker();
  const suspended = addWorker(SUSPENDED_FIELDS);
  const a = await sendWorkerOtp(active.phone);
  const s = await sendWorkerOtp(suspended.phone);
  assert.equal(a.success, true);
  assert.equal(s.success, true);
  assert.equal(a.message, s.message);
  assert.ok(!("reason" in s) && !("code" in s));
});

test("suspended worker is also blocked from the register endpoint", async () => {
  const worker = addWorker(withOtp(SUSPENDED_FIELDS));
  await assert.rejects(
    () =>
      registerWorker({
        name: "New Name",
        skills: "Mason",
        location: "Nashik",
        contact: worker.phone,
        otp: OTP,
      } as any),
    (err: any) => err.status === 403 && err.extra.code === ACCOUNT_SUSPENDED,
  );
  assert.equal(worker.name, "Test Worker", "profile must not be changed");
});

test("worker can sign in again after reactivation", async () => {
  const worker = addWorker(withOtp(SUSPENDED_FIELDS));
  await assert.rejects(
    () => verifyWorkerOtp({ phone: worker.phone, otp: OTP } as any),
    (err: any) => err.extra?.code === ACCOUNT_SUSPENDED,
  );

  Object.assign(worker, { status: "active", suspensionReason: "" });
  await sendWorkerOtp(worker.phone); // fresh OTP, as the real flow does
  const result = await verifyWorkerOtp({
    phone: worker.phone,
    otp: worker.otp,
  } as any);
  assert.equal(result.success, true);
  assert.ok(result.token);
  const { res } = await callApi(result.token);
  assert.equal(res.code, 200);
});

test("active worker with a legacy record (no status) can still sign in", async () => {
  const worker = addWorker(withOtp());
  const result = await verifyWorkerOtp({
    phone: worker.phone,
    otp: OTP,
  } as any);
  assert.ok(result.token);
});

// ── employer login ───────────────────────────────────────────────────────────
test("suspended employer is blocked at login, and the response carries the code and reason", async () => {
  const employer = await addEmployer(SUSPENDED_FIELDS);
  let caught;
  await assert.rejects(
    () => loginEmployer({ email: employer.email, password: "Correct#Pass1" }),
    (err: any) => {
      caught = err;
      return err.status === 403 && err.extra.code === ACCOUNT_SUSPENDED;
    },
  );

  // the employer controller sends errors under the "error" key
  const res = fakeRes();
  sendError(res, caught, "Server error during login", "error");
  assert.equal(res.code, 403);
  assert.equal(res.body.code, ACCOUNT_SUSPENDED);
  assert.equal(res.body.reason, "Repeated fake job postings");
  assert.match(res.body.error, /suspended/i);
});

test("wrong password on a suspended employer is still a plain 401 (no status leak)", async () => {
  const employer = await addEmployer(SUSPENDED_FIELDS);
  await assert.rejects(
    () => loginEmployer({ email: employer.email, password: "Wrong#Pass9" }),
    (err: any) => err.status === 401 && err.message === "Invalid credentials",
  );
});

test("employer can log in again after reactivation, and the new token works", async () => {
  const employer = await addEmployer(SUSPENDED_FIELDS);
  await assert.rejects(
    () => loginEmployer({ email: employer.email, password: "Correct#Pass1" }),
    (err: any) => err.extra?.code === ACCOUNT_SUSPENDED,
  );

  Object.assign(employer, { status: "active", suspensionReason: "" });
  const session = await loginEmployer({
    email: employer.email,
    password: "Correct#Pass1",
  });
  assert.ok(session.token);
  const { res } = await callApi(session.token, requireRole("employer"));
  assert.equal(res.code, 200);
});

test("employer with no status field (old record) can still log in", async () => {
  const employer = await addEmployer();
  assert.equal("status" in employer, false);
  const session = await loginEmployer({
    email: employer.email,
    password: "Correct#Pass1",
  });
  assert.ok(session.token);
});
