import test, { before, after } from "node:test";
import assert from "node:assert/strict";

// Runs against MONGO_TEST_URI (a disposable database) or, when that is not set,
// an in-memory MongoDB from the mongodb-memory-server dev dependency. If neither
// can start (e.g. offline first run), the tests skip instead of failing.
process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/hiremate-test";
process.env.JWT_SECRET ||= "test-only-secret-that-is-long-enough-for-unit-tests";

let mongoose;
let memory;
let ready = false;
let skipReason = "";
let m; // models + services

before(async () => {
  let uri = process.env.MONGO_TEST_URI;
  try {
    if (!uri) {
      const { MongoMemoryServer } = await import("mongodb-memory-server");
      memory = await MongoMemoryServer.create();
      uri = memory.getUri();
    }
    ({ default: mongoose } = await import("mongoose"));
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  } catch (err) {
    skipReason = `no test database available: ${err.message.slice(0, 120)}`;
    return;
  }
  const [
    { default: Report },
    { default: Notification },
    { default: Setting },
    { default: Employer },
    { default: Worker },
    { default: Job },
    reportSvc,
    jobSvc,
    adminReportSvc,
  ] = await Promise.all([
    import("../src/models/Report.js"),
    import("../src/models/Notification.js"),
    import("../src/models/Setting.js"),
    import("../src/models/Employer.js"),
    import("../src/models/Worker.js"),
    import("../src/models/Job.js"),
    import("../src/services/reportService.js"),
    import("../src/services/jobService.js"),
    import("../src/services/adminPortalReportService.js"),
  ]);
  m = { Report, Notification, Setting, Employer, Worker, Job, ...reportSvc, ...jobSvc, ...adminReportSvc };
  // The duplicate guard is a unique index; make sure it exists before racing.
  await Report.init();
  ready = true;
});

after(async () => {
  if (mongoose?.connection?.readyState) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
  await memory?.stop();
});

const uniq = () => Math.random().toString(36).slice(2, 8);
const phone = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

async function setup() {
  const employer = await m.Employer.create({
    companyName: `Co ${uniq()}`,
    email: `${uniq()}@t.test`,
    password: "x",
    phone: phone(),
  });
  const worker = await m.Worker.create({ name: "Ravi", phone: phone() });
  const job = await m.createJob(String(employer._id), {
    jobTitle: "Mason",
    location: "Nashik",
    salary: 800,
    skills: "Mason",
    summary: "",
    vacancies: 1,
  });
  return {
    employer,
    worker,
    job,
    w: { id: String(worker._id), role: "worker" },
    e: { id: String(employer._id), role: "employer" },
  };
}

const rejectsWith = async (promise, status) => {
  await assert.rejects(promise, (err) => {
    assert.equal(err.status, status, err.message);
    return true;
  });
};

const adminReq = (id, body) => ({
  params: { id: String(id) },
  body,
  ip: "127.0.0.1",
  admin: { _id: new mongoose.Types.ObjectId(), name: "Asha Admin", email: "asha@admin.test" },
});

test("a worker's job report is stored with reporter, target, reason and default priority", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { w, worker, job } = await setup();
  await m.Setting.findOneAndUpdate(
    { key: "platform" },
    { $set: { "moderation.defaultReportPriority": "high" } },
    { upsert: true },
  );

  const res = await m.reportJob(String(job._id), w.id, "Asked me to pay a fee first");
  assert.equal(res.success, true);
  assert.match(res.reference, /^RPT-/);

  const saved = await m.Report.findOne({ reference: res.reference }).lean();
  assert.ok(saved, "report document exists");
  assert.equal(String(saved.reporterId), w.id);
  assert.equal(saved.reporterType, "worker");
  assert.equal(saved.reporterName, "Ravi");
  assert.equal(saved.reporterPhone, worker.phone);
  assert.equal(saved.subjectType, "job");
  assert.equal(String(saved.subjectId), String(job._id));
  assert.equal(saved.subjectLabel, "Mason");
  assert.equal(saved.description, "Asked me to pay a fee first");
  assert.equal(saved.priority, "high");
  assert.equal(saved.status, "open");

  // Setting changes apply to the next report, not the stored one.
  await m.Setting.updateOne({ key: "platform" }, { $set: { "moderation.defaultReportPriority": "low" } });
  const other = await setup();
  const second = await m.reportJob(String(other.job._id), other.w.id, "Fake job posting");
  assert.equal((await m.Report.findOne({ reference: second.reference }).lean()).priority, "low");
  assert.equal((await m.Report.findById(saved._id).lean()).priority, "high");
});

test("an employer can report a worker and another employer's job, but not their own job", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e, worker, employer } = await setup();
  const rival = await setup();

  const r1 = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Did not turn up and kept the advance" });
  const doc1 = await m.Report.findOne({ reference: r1.reference }).lean();
  assert.equal(doc1.reporterType, "employer");
  assert.equal(String(doc1.reporterId), e.id);
  assert.equal(doc1.reporterName, employer.companyName);
  assert.equal(doc1.subjectType, "worker");
  assert.equal(doc1.subjectLabel, "Ravi");

  const r2 = await m.createReport({ reporter: e, targetType: "job", targetId: String(rival.job._id), reason: "Copied my job post" });
  assert.equal((await m.Report.findOne({ reference: r2.reference }).lean()).subjectType, "job");

  const own = await setup();
  await rejectsWith(m.createReport({ reporter: own.e, targetType: "job", targetId: String(own.job._id), reason: "Testing my own job" }), 400);
  await rejectsWith(m.createReport({ reporter: e, targetType: "employer", targetId: rival.e.id, reason: "Not allowed target" }), 400);
  await rejectsWith(m.createReport({ reporter: e, targetType: "worker", targetId: "not-an-id", reason: "Bad id here" }), 404);
  await rejectsWith(m.createReport({ reporter: e, targetType: "worker", targetId: String(new mongoose.Types.ObjectId()), reason: "Missing worker" }), 404);
});

test("a second open report on the same target by the same reporter is blocked", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { w, job } = await setup();
  await m.reportJob(String(job._id), w.id, "Looks like a scam");
  await rejectsWith(m.reportJob(String(job._id), w.id, "Still a scam, different words"), 409);
  assert.equal(await m.Report.countDocuments({ reporterId: w.id, subjectId: job._id }), 1);

  // A different reporter may still report the same job.
  const other = await setup();
  await m.createReport({ reporter: other.w, targetType: "job", targetId: String(job._id), reason: "Also looks fake" });
  assert.equal(await m.Report.countDocuments({ subjectId: job._id }), 2);
});

test("two simultaneous identical reports create exactly one", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { w, job } = await setup();
  const results = await Promise.allSettled([
    m.reportJob(String(job._id), w.id, "Double tap one"),
    m.reportJob(String(job._id), w.id, "Double tap two"),
    m.reportJob(String(job._id), w.id, "Double tap three"),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(results.filter((r) => r.status === "rejected").every((r) => r.reason.status === 409));
  assert.equal(await m.Report.countDocuments({ reporterId: w.id, subjectId: job._id }), 1);
});

test("once a report is closed the reporter may report that target again", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { w, job } = await setup();
  const first = await m.reportJob(String(job._id), w.id, "First complaint");
  const doc = await m.Report.findOne({ reference: first.reference });
  doc.status = "rejected";
  await doc.save();
  assert.equal((await m.Report.findById(doc._id).lean()).openKey, undefined);
  await assert.doesNotReject(m.reportJob(String(job._id), w.id, "New problem since then"));
});

test("a reporter is capped per day even if the HTTP limiter resets", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e } = await setup();
  const newWorker = () => m.Worker.create({ name: `W${uniq()}`, phone: phone() });
  for (let i = 0; i < m.MAX_REPORTS_PER_DAY; i += 1) {
    const worker = await newWorker();
    await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: `Spam number ${i}` });
  }
  const worker = await newWorker();
  await rejectsWith(m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "One too many" }), 429);
});

test("reporter identity is visible to admins only; the reported user is never told", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e, worker, employer } = await setup();

  const res = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Rude on site" });
  // The reporter's own receipt carries no identity fields at all.
  assert.deepEqual(Object.keys(res).sort(), ["message", "reference", "success"]);
  // Nothing was sent to the reported worker.
  assert.equal(await m.Notification.countDocuments({ recipient: worker._id }), 0);

  // Admin shape shows who reported.
  const admin = m.reportDto(await m.Report.findOne({ reference: res.reference }).lean());
  assert.equal(admin.reporterId, e.id);
  assert.equal(admin.reporterName, employer.companyName);
  assert.equal(admin.reporterEmail, employer.email);
  assert.equal(admin.reporterType, "employer");

  // Closing it still tells nobody but the reporter (see next test for the reporter's copy).
  const doc = await m.Report.findOne({ reference: res.reference });
  await m.updateReportStatus(adminReq(doc._id, { status: "resolved", resolution: "Worker warned" }));
  assert.equal(await m.Notification.countDocuments({ recipient: worker._id }), 0);
});

test("resolving or dismissing a report notifies the reporter once, with no admin details", async (t) => {
  if (!ready) return t.skip(skipReason);
  const a = await setup();
  const b = await setup();

  const r1 = await m.reportJob(String(a.job._id), a.w.id, "Wrong pay promised");
  const r2 = await m.reportJob(String(b.job._id), b.w.id, "Disliked the job");
  const d1 = await m.Report.findOne({ reference: r1.reference });
  const d2 = await m.Report.findOne({ reference: r2.reference });

  // Under review is not a closing event: no notification yet.
  await m.updateReportStatus(adminReq(d1._id, { status: "under_review" }));
  assert.equal(await m.Notification.countDocuments({ recipient: a.worker._id, type: { $in: ["report_resolved", "report_dismissed"] } }), 0);

  await m.updateReportStatus(adminReq(d1._id, { status: "resolved", resolution: "Employer removed the fee", note: "Internal: called the employer" }));
  await m.updateReportStatus(adminReq(d2._id, { status: "rejected", note: "No policy was broken" }));

  const n1 = await m.Notification.find({ recipient: a.worker._id, type: "report_resolved" }).lean();
  assert.equal(n1.length, 1);
  assert.equal(n1[0].role, "worker");
  assert.match(n1[0].message, new RegExp(r1.reference));
  assert.doesNotMatch(n1[0].message, /Internal|called the employer|removed the fee|Asha/);

  const n2 = await m.Notification.find({ recipient: b.worker._id, type: "report_dismissed" }).lean();
  assert.equal(n2.length, 1);
  assert.doesNotMatch(n2[0].message, /No policy was broken|Asha/);

  // The reporter is the only recipient; the reported employer got nothing.
  assert.equal(await m.Notification.countDocuments({ recipient: a.employer._id, type: /^report_/ }), 0);

  // A closed report cannot be closed again, so no second notification.
  await rejectsWith(m.updateReportStatus(adminReq(d1._id, { status: "rejected", note: "Changed my mind" })), 409);
  assert.equal(await m.Notification.countDocuments({ recipient: a.worker._id, type: /^report_/ }), 1);
});

test("reports from before Part 3 (no reporterId) can still be closed without error", async (t) => {
  if (!ready) return t.skip(skipReason);
  const legacy = await m.Report.create({
    reference: `RPT-LEGACY-${uniq()}`,
    reporterType: "worker",
    subjectType: "job",
    description: "Old report",
  });
  await assert.doesNotReject(m.updateReportStatus(adminReq(legacy._id, { status: "resolved", resolution: "Handled earlier" })));
  assert.equal((await m.Report.findById(legacy._id).lean()).status, "resolved");
});
