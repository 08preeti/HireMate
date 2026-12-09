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
    backfillSvc,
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
    import("../src/services/reportBackfill.js"),
  ]);
  m = { Report, Notification, Setting, Employer, Worker, Job, ...reportSvc, ...jobSvc, ...adminReportSvc, ...backfillSvc };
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

test("a worker's job report is stored with reporter, target, reason and category priority", async (t) => {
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
  // A job report is "job_content": medium by category, whatever the platform default says.
  assert.equal(saved.category, "job_content");
  assert.equal(saved.priority, "medium");
  assert.equal(saved.status, "open");
  // Review deadline: 3 days after filing for a medium report.
  assert.equal(Math.round((saved.dueAt - saved.submittedAt) / 3600000), 72);

  // The platform default only applies to "other" reports, and changes affect the next report only.
  const first = await setup();
  const r1 = await m.createReport({ reporter: first.e, targetType: "worker", targetId: String(first.worker._id), reason: "Rude on site" });
  assert.equal((await m.Report.findOne({ reference: r1.reference }).lean()).priority, "high");
  await m.Setting.updateOne({ key: "platform" }, { $set: { "moderation.defaultReportPriority": "low" } });
  const second = await setup();
  const r2 = await m.createReport({ reporter: second.e, targetType: "worker", targetId: String(second.worker._id), reason: "Rude on site" });
  const saved2 = await m.Report.findOne({ reference: r2.reference }).lean();
  assert.equal(saved2.priority, "low");
  assert.equal(Math.round((saved2.dueAt - saved2.submittedAt) / 3600000), 168);
  assert.equal((await m.Report.findOne({ reference: r1.reference }).lean()).priority, "high");
});

test("safety and harassment reports start critical with a 24 hour deadline, and show as overdue after it", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e, worker } = await setup();
  const res = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Threatened me", category: "harassment" });
  const doc = await m.Report.findOne({ reference: res.reference });
  assert.equal(doc.priority, "critical");
  assert.equal(Math.round((doc.dueAt - doc.submittedAt) / 3600000), 24);
  assert.equal(m.reportDto(doc.toObject()).isOverdue, false);

  // Push the deadline into the past: flagged in the admin list and in the overdue filter.
  await m.Report.updateOne({ _id: doc._id }, { $set: { dueAt: new Date(Date.now() - 60000) } });
  assert.equal(m.reportDto(await m.Report.findById(doc._id).lean()).isOverdue, true);
  const overdue = await m.listReports({ overdue: "true" });
  assert.ok(overdue.data.some((r) => r.reference === res.reference));

  // Closing it clears the flag.
  await m.updateReportStatus(adminReq(doc._id, { status: "rejected", note: "No action needed" }));
  assert.equal(m.reportDto(await m.Report.findById(doc._id).lean()).isOverdue, false);
  assert.ok(!(await m.listReports({ overdue: "true" })).data.some((r) => r.reference === res.reference));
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
  // A normal report tells the reported worker that one exists: once, and never who filed it.
  const told = await m.Notification.find({ recipient: worker._id }).lean();
  assert.equal(told.length, 1);
  assert.equal(told[0].type, "report_received");
  for (const secret of [employer.companyName, employer.email, employer.phone, "Rude on site"])
    assert.ok(!told[0].message.includes(secret) && !told[0].title.includes(secret), `notification leaks "${secret}"`);

  // Admin shape shows who reported.
  const admin = m.reportDto(await m.Report.findOne({ reference: res.reference }).lean());
  assert.equal(admin.reporterId, e.id);
  assert.equal(admin.reporterName, employer.companyName);
  assert.equal(admin.reporterEmail, employer.email);
  assert.equal(admin.reporterType, "employer");

  // Closing it adds one outcome notice for the reported worker, with no admin text and no reporter details.
  const doc = await m.Report.findOne({ reference: res.reference });
  await m.updateReportStatus(adminReq(doc._id, { status: "resolved", resolution: "Worker warned" }));
  const after = await m.Notification.find({ recipient: worker._id }).sort({ createdAt: 1 }).lean();
  assert.deepEqual(after.map((n) => n.type).sort(), ["report_outcome", "report_received"]);
  for (const n of after)
    for (const secret of [employer.companyName, employer.email, employer.phone, "Worker warned", "Asha"])
      assert.ok(!n.message.includes(secret), `notification leaks "${secret}"`);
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

  // The reported employer is told about the report and its closing, but never gets the reporter's
  // notifications (under review / resolved / dismissed) or any admin text.
  const employerNotes = await m.Notification.find({ recipient: a.employer._id, type: /^report_/ }).lean();
  assert.deepEqual(employerNotes.map((n) => n.type).sort(), ["report_outcome", "report_received"]);
  for (const n of employerNotes) assert.doesNotMatch(n.message, /Internal|called the employer|removed the fee|Asha|Ravi/);

  // A closed report cannot be closed again, so no second notification for anyone.
  const reporterBefore = await m.Notification.countDocuments({ recipient: a.worker._id, type: /^report_/ });
  const employerBefore = await m.Notification.countDocuments({ recipient: a.employer._id, type: /^report_/ });
  await rejectsWith(m.updateReportStatus(adminReq(d1._id, { status: "rejected", note: "Changed my mind" })), 409);
  assert.equal(await m.Notification.countDocuments({ recipient: a.worker._id, type: /^report_/ }), reporterBefore);
  assert.equal(await m.Notification.countDocuments({ recipient: a.employer._id, type: /^report_/ }), employerBefore);
  // Under review + resolved: two updates for the reporter, nothing else.
  assert.equal(reporterBefore, 2);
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

// ── Phase 1: categories, disclosure, lifecycle, backfill ───────────────────────────────────

test("the reporter's category is checked: unknown, internal and wrong-for-the-target are refused", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e, worker } = await setup();
  const target = { reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Something happened" };
  await rejectsWith(m.createReport({ ...target, category: "appeal" }), 400);
  await rejectsWith(m.createReport({ ...target, category: "no_such_category" }), 400);
  await rejectsWith(m.createReport({ ...target, category: ["safety"] }), 400);
  await rejectsWith(m.createReport({ ...target, category: "payment" }), 400); // an employer cannot report a worker for non-payment
  assert.equal(await m.Report.countDocuments({ reporterId: e.id }), 0);

  // A valid one is stored and sets the priority and deadline.
  const ok = await m.createReport({ ...target, category: "asking_for_money" });
  const saved = await m.Report.findOne({ reference: ok.reference }).lean();
  assert.equal(saved.category, "asking_for_money");
  assert.equal(saved.priority, "high");
  assert.equal(Math.round((saved.dueAt - saved.submittedAt) / 3600000), 48);
});

test("job reports take a category from the worker's reason; the job endpoint refuses ones that do not fit", async (t) => {
  if (!ready) return t.skip(skipReason);
  const a = await setup();
  const b = await setup();
  const c = await setup();
  const r1 = await m.reportJob(String(a.job._id), a.w.id, "Wanted a fee before starting", "asking_for_money");
  const r2 = await m.reportJob(String(b.job._id), b.w.id, "Salary shown is wrong", "wrong_info");
  assert.equal((await m.Report.findOne({ reference: r1.reference }).lean()).priority, "high");
  const low = await m.Report.findOne({ reference: r2.reference }).lean();
  assert.equal(low.category, "wrong_info");
  assert.equal(low.priority, "low");
  assert.equal(Math.round((low.dueAt - low.submittedAt) / 3600000), 168);
  // "payment" is for employers, not jobs; and no category still works (older clients).
  await rejectsWith(m.reportJob(String(c.job._id), c.w.id, "Did not pay me", "payment"), 400);
  const legacy = await m.reportJob(String(c.job._id), c.w.id, "Looks fake");
  assert.equal((await m.Report.findOne({ reference: legacy.reference }).lean()).category, "job_content");
});

test("safety and harassment reports stay hidden from the reported person until an admin warns them", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e, worker } = await setup();
  const res = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "He threatened me", category: "harassment" });
  const wAccount = { id: String(worker._id), role: "worker" };

  // Filing tells the reported worker nothing, and the report is not in their list.
  assert.equal(await m.Notification.countDocuments({ recipient: worker._id }), 0);
  assert.equal((await m.listReportsAboutMe(wAccount)).total, 0);

  // Closing a report they were never told about stays silent too.
  const doc = await m.Report.findOne({ reference: res.reference });
  await m.updateReportStatus(adminReq(doc._id, { status: "rejected", note: "Not enough to act on" }));
  assert.equal(await m.Notification.countDocuments({ recipient: worker._id }), 0);
  assert.equal((await m.listReportsAboutMe(wAccount)).total, 0);
  assert.equal((await m.Report.findById(doc._id).lean()).subjectNotices.length, 0);

  // A second report is warned about: now the worker is told, and can see it (without the reporter's words).
  const e2 = (await setup()).e;
  const res2 = await m.createReport({ reporter: e2, targetType: "worker", targetId: String(worker._id), reason: "He threatened me again", category: "harassment" });
  const doc2 = await m.Report.findOne({ reference: res2.reference });
  await m.actOnReport(adminReq(doc2._id, { action: "warn", message: "Keep conversations respectful." }));
  assert.equal(await m.Notification.countDocuments({ recipient: worker._id, type: "report_warning" }), 1);
  const seen = await m.listReportsAboutMe(wAccount);
  assert.equal(seen.total, 1);
  assert.equal(seen.reports[0].category, "harassment");
  assert.equal(seen.reports[0].notices[0].kind, "warning");
});

test("the reported person's list never carries the reporter's words or identity", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e, worker, employer } = await setup();
  await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Ravi stole my tools at the Gangapur site", category: "misconduct" });
  const seen = await m.listReportsAboutMe({ id: String(worker._id), role: "worker" });
  assert.equal(seen.total, 1);
  const json = JSON.stringify(seen);
  for (const secret of ["stole my tools", "Gangapur", employer.companyName, employer.email, employer.phone, e.id])
    assert.ok(!json.includes(secret), `leaks "${secret}"`);
  assert.equal(seen.reports[0].category, "misconduct");
  assert.ok(!("reason" in seen.reports[0]));
});

test("deciding a report opens a 14 day appeal window, then it is closed", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e, worker } = await setup();
  const res = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Did not turn up", category: "no_show" });
  const doc = await m.Report.findOne({ reference: res.reference });
  assert.equal(m.reportDto(doc.toObject()).stage, "submitted");
  await m.updateReportStatus(adminReq(doc._id, { status: "under_review" }));
  assert.equal(m.reportDto(await m.Report.findById(doc._id).lean()).stage, "under_review");

  await m.updateReportStatus(adminReq(doc._id, { status: "resolved", resolution: "Warned" }));
  const closed = await m.Report.findById(doc._id).lean();
  assert.ok(closed.closedAt && closed.appealDeadline);
  assert.equal(Math.round((closed.appealDeadline - closed.closedAt) / 86400000), 14);
  assert.equal(m.reportDto(closed).stage, "appeal_window");

  // Once the window has passed it is closed for good.
  await m.Report.updateOne({ _id: doc._id }, { $set: { appealDeadline: new Date(Date.now() - 1000) } });
  assert.equal(m.reportDto(await m.Report.findById(doc._id).lean()).stage, "closed");
});

test("older open reports get a review deadline at startup, once", async (t) => {
  if (!ready) return t.skip(skipReason);
  const submittedAt = new Date(Date.now() - 5 * 86400000);
  const mk = (extra) => ({ reference: `RPT-OLD-${uniq()}`, reporterType: "worker", subjectType: "job", description: "Filed before deadlines existed", submittedAt, ...extra });
  const open = await m.Report.create(mk({ priority: "high" }));
  const done = await m.Report.create(mk({ priority: "high", status: "resolved" }));
  const hasDue = await m.Report.create(mk({ priority: "low", dueAt: new Date("2030-01-01T00:00:00Z") }));
  // Create may have been given no dueAt; make sure of it.
  await m.Report.updateMany({ _id: { $in: [open._id, done._id] } }, { $unset: { dueAt: 1 } });

  assert.ok((await m.backfillReportDueDates()) >= 1);
  const o = await m.Report.findById(open._id).lean();
  assert.equal(Math.round((o.dueAt - submittedAt) / 3600000), 48); // high
  assert.equal(m.reportDto(o).isOverdue, true); // 5 days old, 48h deadline
  assert.equal((await m.Report.findById(done._id).lean()).dueAt, undefined); // closed reports are left alone
  assert.equal((await m.Report.findById(hasDue._id).lean()).dueAt.toISOString(), "2030-01-01T00:00:00.000Z");
  assert.equal(await m.backfillReportDueDates(), 0); // safe to run again
});
