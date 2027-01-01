import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://localhost/unused";
process.env.JWT_SECRET ||= "test-secret";

// These tests run the REAL services. Only the Mongoose model query methods are
// replaced by an in-memory store, and `sift` (the query-matching engine inside
// Mongoose) evaluates the REAL filters the services build. No database needed.

const { default: mongoose } = await import("mongoose");
const { default: sift }: any = await import("sift");
const { default: Job } = await import("../src/models/Job.js");
const { default: Application } = await import("../src/models/Application.js");
const { default: Worker } = await import("../src/models/Worker.js");
const { default: Employer } = await import("../src/models/Employer.js");
const { default: Notification } = await import("../src/models/Notification.js");
const { default: Setting } = await import("../src/models/Setting.js");
const { default: AuditLog } = await import("../src/models/AuditLog.js");
const jobService = await import("../src/services/jobService.js");
const { applyToJob, decideApplication } = await import("../src/services/applicationService.js");
const { acceptJob, findNearbyJobs } = await import("../src/services/workerService.js");
const { moderateJob, listJobs, moderationCounts } = await import(
  "../src/services/adminPortalJobService.js"
);
const { listEmployerJobs } = await import("../src/services/employerJobService.js");
const { isJobPublic, publicJobFilter } = await import("../src/utils/jobModeration.js");

// ── in-memory store ──────────────────────────────────────────────────────────
const db = { jobs: [], apps: [], workers: [], notifs: [], settings: [], audits: [] };
const calls = { workerFind: 0, selects: [] };
const patched = [];
const oid = () => new mongoose.Types.ObjectId().toString();

function patch(Model, name, impl) {
  patched.push([Model, name, Model[name]]);
  Model[name] = impl;
}

const strip$expr = (filter = {}) => {
  const { $expr: _ignored, ...rest }: any = filter;
  return rest;
};
const match = (docs, filter) => docs.filter(sift(strip$expr(filter)));

/** A thenable query that supports the chain methods the services use. */
function query(get, label) {
  const q = {
    select: (arg) => (calls.selects.push([label, arg]), q),
    sort: () => q,
    limit: () => q,
    skip: () => q,
    lean: () => q,
    session: () => q,

    cursor: async function* () {
      const docs = await get();
      for (const doc of docs) {
        yield doc;
      }
    },

    then: (resolve, reject) =>
      Promise.resolve().then(get).then(resolve, reject),
  };

  return q;
}

function makeDoc(fields, defaults = {}) {
  const doc = { _id: oid(), ...defaults, ...fields };
  Object.defineProperty(doc, "toObject", { value: () => ({ ...doc }), enumerable: false });
  Object.defineProperty(doc, "save", { value: async () => doc, enumerable: false });
  return doc;
}

function applyUpdate(doc, update) {
  if (Array.isArray(update)) return; // aggregation pipelines are handled by the caller
  for (const [op, body] of Object.entries(update)) {
    if (op === "$set") Object.assign(doc, body);
    else if (op === "$unset") for (const key of Object.keys(body)) delete doc[key];
    else if (op === "$push")
      for (const [key, value] of Object.entries(body)) doc[key] = [...(doc[key] ?? []), value];
    else if (op === "$setOnInsert") Object.assign(doc, body);
  }
}

before(() => {
  // Job
  patch(Job, "create", async (fields) => {
    const doc = makeDoc(fields, {
      status: "active",
      moderationStatus: "approved", // the schema default
      moderationReason: "",
      vacancies: 1,
      filledPositions: 0,
    });
    db.jobs.push(doc);
    return doc;
  });
  patch(Job, "find", (filter) => query(() => match(db.jobs, filter), "Job.find"));
  patch(Job, "findById", (id) =>
    query(() => db.jobs.find((j) => j._id === String(id)) ?? null, "Job.findById"),
  );
  patch(Job, "exists", (filter) =>
    query(() => (match(db.jobs, filter)[0] ? { _id: "x" } : null), "Job.exists"),
  );
  patch(Job, "updateOne", async (filter, update) => {
    const doc = match(db.jobs, filter)[0];
    if (doc) applyUpdate(doc, update);
    return { modifiedCount: doc ? 1 : 0 };
  });
  // used by releaseVacancy: one reserved position goes back
  patch(Job, "findOneAndUpdate", async (filter, update) => {
    const doc = match(db.jobs, filter)[0];
    if (!doc) return null;
    if (Array.isArray(update)) {
      doc.filledPositions -= 1;
      if (doc.status === "filled" && doc.filledPositions < doc.vacancies) doc.status = "active";
    } else applyUpdate(doc, update);
    return doc;
  });
  patch(Job, "countDocuments", async (filter) => match(db.jobs, filter).length);
  patch(Job, "aggregate", async () => {
    const tally = new Map();
    for (const job of db.jobs) {
      const key = job.moderationStatus ?? "approved";
      tally.set(key, (tally.get(key) ?? 0) + 1);
    }
    return [...tally].map(([_id, count]) => ({ _id, count }));
  });

  // Application
  patch(Application, "create", async (fields) =>
  (db.apps.push(
    makeDoc(fields, { status: "pending", timeline: [{ event: "submitted", by: "worker" }] }),
  ),
    db.apps.at(-1)),
  );
  patch(Application, "findOne", (filter) =>
    query(() => match(db.apps, filter)[0] ?? null, "Application.findOne"),
  );
  patch(Application, "findById", (id) =>
    query(() => db.apps.find((a) => a._id === String(id)) ?? null, "Application.findById"),
  );
  patch(Application, "exists", (filter) =>
    query(() => (match(db.apps, filter)[0] ? { _id: "x" } : null), "Application.exists"),
  );
  patch(Application, "find", (filter) =>
    query(() => match(db.apps, filter), "Application.find"),
  );
  patch(Application, "findOneAndUpdate", async (filter, update) => {
    const doc = match(db.apps, filter)[0];
    if (!doc) return null;
    applyUpdate(doc, update);
    return doc;
  });
  patch(Application, "countDocuments", async (filter) => match(db.apps, filter).length);
  patch(Application, "aggregate", async () => []);

  // Worker
  patch(Worker, "findById", (id) =>
    query(() => db.workers.find((w) => w._id === String(id)) ?? null, "Worker.findById"),
  );
  patch(Worker, "find", () => {
    calls.workerFind += 1;
    return query(() => [], "Worker.find");
  });
  patch(Worker, "findOne", () => query(() => null, "Worker.findOne"));

  patch(Employer, "find", () => query(() => [], "Employer.find"));

  // Notification: bulkWrite with the unique (recipient, dedupeKey) upsert behaviour
  patch(Notification, "bulkWrite", async (ops) => {
    const upsertedIds = {};
    let upsertedCount = 0;
    ops.forEach(({ updateOne: { filter, update } }, index) => {
      const exists = db.notifs.some(
        (n) => String(n.recipient) === String(filter.recipient) && n.dedupeKey === filter.dedupeKey,
      );
      if (exists) return;
      const doc = makeDoc({ ...filter, ...update.$setOnInsert, isRead: false });
      db.notifs.push(doc);
      upsertedIds[index] = doc._id;
      upsertedCount += 1;
    });
    return { upsertedCount, upsertedIds };
  });

  // Settings + audit
  patch(Setting, "findOne", () => query(() => db.settings[0] ?? null, "Setting.findOne"));
  patch(AuditLog, "create", async (doc) => (db.audits.push(doc), doc));
});

after(() => {
  for (const [Model, name, original] of patched.reverse()) Model[name] = original;
});

beforeEach(() => {
  for (const key of Object.keys(db)) db[key] = [];
  calls.workerFind = 0;
  calls.selects = [];
});

// ── helpers ──────────────────────────────────────────────────────────────────
const title = (en) => ({ en, hi: en, mr: en });
const owner = oid();

function addJob(fields = {}) {
  const doc = makeDoc(
    {
      employer: owner,
      jobTitle: title("Mason"),
      location: title("Nashik"),
      skills: title("Mason"),
      description: title("Brick work"),
      salary: 800,
      status: "active",
      vacancies: 2,
      filledPositions: 0,
      createdAt: new Date(),
      ...fields,
    },
    {},
  );
  db.jobs.push(doc);
  return doc;
}
const addLegacyJob = (fields = {}) => {
  const job = addJob(fields);
  delete job.moderationStatus; // created before the Admin portal: no field at all
  return job;
};
function addWorker(fields = {}) {
  const doc = makeDoc({ name: "Asha", phone: `98${Math.floor(Math.random() * 1e8)}`, ...fields });
  db.workers.push(doc);
  return doc;
}
function addApp(job, worker, status, fields = {}) {
  const doc = makeDoc({
    job: job._id,
    employer: job.employer,
    worker: worker._id,
    applicantName: worker.name,
    applicantContact: worker.phone,
    status,
    timeline: [{ event: "submitted", by: "worker" }],
    ...fields,
  });
  db.apps.push(doc);
  return doc;
}
const adminReq = (jobId, body) => ({
  params: { id: jobId },
  body: { confirmation: true, ...body },
  admin: { _id: oid(), name: "Admin", email: "admin@example.test" },
  get: () => "",
  ip: "127.0.0.1",
});
const moderate = (job, action, reason = "Posted a fake salary") =>
  moderateJob(adminReq(job._id, { action, reason }));
const notifsFor = (recipient, type) =>
  db.notifs.filter((n) => String(n.recipient) === String(recipient) && n.type === type);
const newJobFields = () => ({
  jobTitle: "Plumber",
  skills: "Plumber",
  location: "Nashik",
  salary: 900,
  summary: "",
  vacancies: 1,
});
const rejects = (status, code?: any) => (err) =>
  err.status === status && (code === undefined || err.extra?.code === code);

// ── visibility rule ──────────────────────────────────────────────────────────
test("approved and legacy (field missing / null) are public; everything else is not", () => {
  for (const job of [{}, { moderationStatus: undefined }, { moderationStatus: null }, { moderationStatus: "approved" }])
    assert.equal(isJobPublic(job), true, JSON.stringify(job));
  for (const status of ["pending", "rejected", "suspended", "something-new", ""])
    assert.equal(isJobPublic({ moderationStatus: status }), false, status);

  // and the Mongo filter agrees with the helper
  const matches = sift(publicJobFilter());
  assert.equal(matches({}), true);
  assert.equal(matches({ moderationStatus: "approved" }), true);
  assert.equal(matches({ moderationStatus: "rejected" }), false);
});

// ── public list ──────────────────────────────────────────────────────────────
test("rejected, suspended and pending jobs are not in the public list; approved and legacy jobs are", async () => {
  const approved = addJob({ moderationStatus: "approved" });
  const legacy = addLegacyJob();
  addJob({ moderationStatus: "rejected", moderationReason: "Fake" });
  addJob({ moderationStatus: "suspended", moderationReason: "Spam" });
  addJob({ moderationStatus: "pending" });

  const ids = (await jobService.listActiveJobs()).map((j) => j._id).sort();
  assert.deepEqual(ids, [approved._id, legacy._id].sort());
});

test("the public list never asks the database for the admin's moderation notes", async () => {
  addJob({ moderationStatus: "approved" });
  await jobService.listActiveJobs();
  const select = calls.selects.find(([label]) => label === "Job.find")[1];
  assert.match(select, /-moderationReason/);
  assert.match(select, /-contactInfo/);
});

test("rejected jobs are also missing from the nearby list", async () => {
  const near = { latitude: 19.99, longitude: 73.78 };
  const good = addJob({ ...near });
  addJob({ ...near, moderationStatus: "rejected" });
  const nearbyJobs = await findNearbyJobs(19.99, 73.78);

const ids = nearbyJobs.map((job) =>
  String((job as { _id: unknown })._id),
);

assert.deepEqual(ids, [String(good._id)]);
  assert.deepEqual(ids, [good._id]);
});

// ── public detail ────────────────────────────────────────────────────────────
test("a rejected job detail is a 404 for visitors, other workers and other employers", async () => {
  const job = addJob({ moderationStatus: "rejected", moderationReason: "Fake" });
  const stranger = addWorker();
  for (const auth of [undefined, { role: "worker", id: stranger._id, phone: stranger.phone }, { role: "employer", id: oid() }])
    await assert.rejects(() => jobService.getPublicJob(job._id, auth), rejects(404));
});

test("the owning employer still sees a rejected job, with the reason", async () => {
  const job = addJob({ moderationStatus: "rejected", moderationReason: "Fake salary" });
  const seen = await jobService.getPublicJob(job._id, { role: "employer", id: owner });
  assert.equal(seen.moderationStatus, "rejected");
  assert.equal(seen.moderationReason, "Fake salary");
});

test("a worker who already applied can still open the job, but never sees the admin's reason", async () => {
  const job = addJob({ moderationStatus: "suspended", moderationReason: "Internal note" });
  const worker = addWorker();
  addApp(job, worker, "confirmed");
  const seen = await jobService.getPublicJob(job._id, {
    role: "worker",
    id: worker._id,
    phone: worker.phone,
  });
  assert.equal(seen._id, job._id);
  assert.equal("moderationReason" in seen, false);
});

test("an approved job's detail does not leak old moderation notes to the public", async () => {
  const job = addJob({ moderationStatus: "approved", moderationReason: "restored after check" });
  const seen = await jobService.getPublicJob(job._id, undefined);
  assert.equal("moderationReason" in seen, false);
});

test("rejected and suspended jobs serve no photos", async () => {
  for (const moderationStatus of ["rejected", "suspended"]) {
    const job = addJob({ moderationStatus });
    job.photos = [{ contentType: "image/png", data: Buffer.from("x") }];
    await assert.rejects(() => jobService.getJobPhoto(job._id, 0), rejects(404));
  }
  const ok = addJob({ moderationStatus: "approved" });
  ok.photos = [{ contentType: "image/png", data: Buffer.from("x") }];
  assert.equal((await jobService.getJobPhoto(ok._id, 0)).contentType, "image/png");
});

// ── apply flow ───────────────────────────────────────────────────────────────
test("applying to a rejected job fails and creates no application", async () => {
  const job = addJob({ moderationStatus: "rejected" });
  const worker = addWorker();
  await assert.rejects(
    () => applyToJob(worker._id, job._id, ({ message: "hi" } as any)),
    rejects(409, "JOB_NOT_AVAILABLE"),
  );
  assert.equal(db.apps.length, 0);
});

test("suspended and pending jobs cannot be applied to either (apply and quick-accept paths)", async () => {
  const worker = addWorker();
  for (const moderationStatus of ["suspended", "pending"]) {
    const job = addJob({ moderationStatus });
    await assert.rejects(() => applyToJob(worker._id, job._id, ({} as any)), rejects(409, "JOB_NOT_AVAILABLE"));
    await assert.rejects(() => acceptJob(worker._id, job._id), rejects(409, "JOB_NOT_AVAILABLE"));
  }
  assert.equal(db.apps.length, 0);
});

test("approved jobs and legacy jobs (no field) can still be applied to", async () => {
  const worker = addWorker();
  const approved = addJob({ moderationStatus: "approved" });
  const legacy = addLegacyJob();
  assert.ok(await applyToJob(worker._id, approved._id, ({} as any)));
  assert.ok(await applyToJob(worker._id, legacy._id, ({} as any)));
  assert.equal(db.apps.length, 2);
});

test("an employer cannot accept an application on a job that moderation took offline", async () => {
  const job = addJob({ moderationStatus: "rejected" });
  const worker = addWorker();
  const app = addApp(job, worker, "pending");
  await assert.rejects(
    () => decideApplication(owner, app._id, "accepted"),
    rejects(409, "JOB_NOT_AVAILABLE"),
  );
  assert.equal(app.status, "pending");
});

test("after the job is approved again, applying works again", async () => {
  const job = addJob({ moderationStatus: "rejected" });
  const worker = addWorker();
  await assert.rejects(() => applyToJob(worker._id, job._id, ({} as any)), rejects(409));
  await moderate(job, "approve", "");
  assert.ok(await applyToJob(worker._id, job._id, ({} as any)));
});

// ── posting a job and the autoApproveJobs setting ────────────────────────────
test("autoApproveJobs OFF: a new job is pending, hidden, and workers are not notified", async () => {
  db.settings.push({ key: "platform", moderation: { autoApproveJobs: false } });
  const created = await jobService.createJob(owner, newJobFields());
  assert.equal(created.moderationStatus, "pending");
  assert.equal(calls.workerFind, 0, "matching workers must not be scanned for a pending job");
  assert.equal((await jobService.listActiveJobs()).length, 0);
});

test("autoApproveJobs OFF: the pending job shows in the admin pending queue", async () => {
  db.settings.push({ key: "platform", moderation: { autoApproveJobs: false } });
  await jobService.createJob(owner, newJobFields());
  addJob({ moderationStatus: "approved" });
  const queue = await listJobs({ moderationStatus: "pending" });
  assert.equal(queue.data.length, 1);
  assert.equal(queue.data[0].moderationStatus, "pending");
  assert.equal(queue.counts.pending, 1);
});

test("autoApproveJobs ON: new jobs are approved and live, as before", async () => {
  db.settings.push({ key: "platform", moderation: { autoApproveJobs: true } });
  const created = await jobService.createJob(owner, newJobFields());
  assert.equal(created.moderationStatus, "approved");
  assert.equal(calls.workerFind, 1, "matching workers are notified");
  assert.equal((await jobService.listActiveJobs()).length, 1);
});

test("with no settings document at all, new jobs are approved (old behaviour)", async () => {
  const created = await jobService.createJob(owner, newJobFields());
  assert.equal(created.moderationStatus, "approved");
});

test("a client cannot post a job as already approved through the request body", async () => {
  db.settings.push({ key: "platform", moderation: { autoApproveJobs: false } });
  const created = await jobService.createJob(owner, {
    ...newJobFields(),
    moderationStatus: "approved",
  });
  assert.equal(created.moderationStatus, "pending");
});

// ── admin: pending filter and counts ─────────────────────────────────────────
test("admin pending filter returns only pending jobs; counts cover the whole platform", async () => {
  addJob({ moderationStatus: "pending" });
  addJob({ moderationStatus: "pending" });
  addJob({ moderationStatus: "approved" });
  addLegacyJob();
  addJob({ moderationStatus: "rejected" });

  const pending = await listJobs({ moderationStatus: "pending" });
  assert.equal(pending.data.length, 2);
  assert.ok(pending.data.every((j) => j.moderationStatus === "pending"));
  assert.deepEqual(pending.counts, { pending: 2, approved: 2, rejected: 1, suspended: 0 });

  const approved = await listJobs({ moderationStatus: "approved" });
  assert.equal(approved.data.length, 2, "legacy job counts as approved");
});

test("moderation counts ignore unknown values", async () => {
  addJob({ moderationStatus: "pending" });
  addJob({ moderationStatus: "mystery" });
  assert.deepEqual(await moderationCounts(), { pending: 1, approved: 0, rejected: 0, suspended: 0 });
});

// ── reject / suspend: employer notification ──────────────────────────────────
test("rejecting a job notifies the employer with the reason; lifecycle is untouched", async () => {
  const job = addJob({ status: "active" });
  const result = await moderate(job, "reject", "Salary is fake");

  assert.equal(job.moderationStatus, "rejected");
  assert.equal(job.status, "active", "open/filled/closed must not change");
  assert.equal(result.lifecycleStatus, "active");

  const [note] = notifsFor(owner, "job_moderated");
  assert.ok(note, "employer gets an in-app notification");
  assert.equal(note.role, "employer");
  assert.match(note.title, /rejected/i);
  assert.match(note.message, /Salary is fake/);
  assert.deepEqual(note.meta, { moderationStatus: "rejected", reason: "Salary is fake" });
});

test("suspending a job notifies the employer too", async () => {
  const job = addJob();
  await moderate(job, "suspend", "Reported by workers");
  const [note] = notifsFor(owner, "job_moderated");
  assert.match(note.title, /suspended/i);
  assert.equal(note.meta.reason, "Reported by workers");
});

test("approving a pending job tells the employer and then notifies matching workers once", async () => {
  const job = addJob({ moderationStatus: "pending" });
  await moderate(job, "approve", "");
  assert.match(notifsFor(owner, "job_moderated")[0].title, /live/i);
  assert.equal(calls.workerFind, 1);
});

test("approving a legacy job (no field) does not announce it again", async () => {
  const job = addLegacyJob();
  await moderate(job, "approve", "");
  assert.equal(notifsFor(owner, "job_moderated").length, 0);
  assert.equal(calls.workerFind, 0);
});

// ── reject / suspend: workers who already applied ────────────────────────────
test("workers who already applied: pending is declined, unconfirmed offer is cancelled and its vacancy freed, committed work is kept", async () => {
  const job = addJob({ vacancies: 2, filledPositions: 3 }); // 1 offer + 1 confirmed + 1 completed reserved
  const [wPending, wOffer, wConfirmed, wTravelling, wDone] = [1, 2, 3, 4, 5].map(() => addWorker());
  const pending = addApp(job, wPending, "pending");
  const offer = addApp(job, wOffer, "accepted");
  const confirmed = addApp(job, wConfirmed, "confirmed");
  const travelling = addApp(job, wTravelling, "on_the_way");
  const done = addApp(job, wDone, "completed", { isCompleted: true });

  const result = await moderate(job, "reject", "Fraudulent employer");

  assert.equal(pending.status, "declined");
  assert.equal(pending.timeline.at(-1).by, "admin");

  assert.equal(offer.status, "cancelled");
  assert.match(offer.cancellationReason, /moderation/i);
  assert.equal(job.filledPositions, 2, "the cancelled offer's reserved position is released");

  assert.equal(confirmed.status, "confirmed");
  assert.equal(travelling.status, "on_the_way");
  assert.equal(done.status, "completed");

  assert.deepEqual(result.applications, { declined: 1, cancelled: 1, notifiedCommitted: 2 });
  assert.equal(job.status, "active", "lifecycle is unchanged");
});

test("every affected worker gets a notification, completed work gets none, and the admin's reason is never sent to workers", async () => {
  const job = addJob();
  const [a, b, c, d] = [1, 2, 3, 4].map(() => addWorker());
  addApp(job, a, "pending");
  addApp(job, b, "accepted");
  addApp(job, c, "arrived");
  addApp(job, d, "completed", { isCompleted: true });

  await moderate(job, "suspend", "Secret internal reason XYZ");

  const outcome = (w) => notifsFor(w._id, "job_unavailable")[0]?.meta?.outcome;
  assert.equal(outcome(a), "declined");
  assert.equal(outcome(b), "cancelled");
  assert.equal(outcome(c), "held");
  assert.equal(outcome(d), undefined);

  const toWorkers = db.notifs.filter((n) => n.role === "worker");
  assert.equal(toWorkers.length, 3);
  for (const n of toWorkers) {
    assert.ok(!/XYZ/.test(n.message), "reason must not reach workers");
    assert.ok(!n.meta?.reason);
  }
  assert.match(notifsFor(c._id, "job_unavailable")[0].message, /not cancelled automatically/i);
});

test("moderating twice does not re-process or duplicate worker notifications", async () => {
  const job = addJob();
  const w = addWorker();
  addApp(job, w, "pending");
  await moderate(job, "reject", "First reason");
  await moderate(job, "suspend", "Second reason");
  assert.equal(notifsFor(w._id, "job_unavailable").length, 1);
});

test("approving a job again does not revive applications that were ended", async () => {
  const job = addJob();
  const w = addWorker();
  const app = addApp(job, w, "pending");
  await moderate(job, "reject", "Fake job");
  await moderate(job, "approve", "");
  assert.equal(app.status, "declined");
  assert.ok(await applyToJob(oid() && addWorker()._id, job._id, ({} as any)), "new applications work again");
});

// ── employer dashboard data ──────────────────────────────────────────────────
test("employer sees rejected/suspended/pending jobs with the reason; approved jobs carry no reason", async () => {
  addJob({ moderationStatus: "rejected", moderationReason: "Fake salary" });
  addJob({ moderationStatus: "suspended", moderationReason: "Reported" });
  addJob({ moderationStatus: "pending" });
  addJob({ moderationStatus: "approved", moderationReason: "old restore note" });
  addLegacyJob();

  const { jobs, summary } = await listEmployerJobs(owner);
  assert.equal(jobs.length, 5);

  const by = (status) => jobs.filter((j) => j.moderationStatus === status);
  assert.equal(by("rejected")[0].moderationReason, "Fake salary");
  assert.equal(by("suspended")[0].moderationReason, "Reported");
  assert.equal(by("pending")[0].moderationReason, "");
  assert.ok(by("approved").every((j) => j.moderationReason === ""));
  assert.equal(by("approved").length, 2, "the legacy job is reported as approved");

  assert.equal(summary.pendingReviewJobs, 1);
  assert.equal(summary.rejectedJobs, 1);
  assert.equal(summary.suspendedJobs, 1);
  assert.equal(summary.totalJobs, 5);
  assert.equal(summary.activeJobs, 5, "lifecycle counts are unchanged");
  assert.equal(summary.totalVacancies, 4, "only the 2 visible jobs (2 vacancies each) count as open vacancies");
});
