import test, { before, after } from "node:test";
import assert from "node:assert/strict";

// Runs against MONGO_TEST_URI (a disposable database) or, when that is not set,
// an in-memory MongoDB from the mongodb-memory-server dev dependency. If neither
// can start (e.g. offline first run), the tests skip instead of failing.
process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/hiremate-test";
process.env.JWT_SECRET ||= "test-only-secret-that-is-long-enough-for-unit-tests";
process.env.ADMIN_JWT_SECRET ||= "test-admin-jwt-secret-with-more-than-32-chars";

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
    { default: Strike },
    { default: Admin },
    { default: AuditLog },
    { default: Notification },
    { default: Setting },
    { default: Employer },
    { default: Worker },
    { default: Job },
    reportSvc,
    appealSvc,
    jobSvc,
    adminReportSvc,
    adminWorkerSvc,
    adminAdminSvc,
    adminSettingsSvc,
    backfillSvc,
  ] = await Promise.all([
    import("../src/models/Report.js"),
    import("../src/models/Strike.js"),
    import("../src/models/Admin.js"),
    import("../src/models/AuditLog.js"),
    import("../src/models/Notification.js"),
    import("../src/models/Setting.js"),
    import("../src/models/Employer.js"),
    import("../src/models/Worker.js"),
    import("../src/models/Job.js"),
    import("../src/services/reportService.js"),
    import("../src/services/appealService.js"),
    import("../src/services/jobService.js"),
    import("../src/services/adminPortalReportService.js"),
    import("../src/services/adminPortalWorkerService.js"),
    import("../src/services/adminPortalAdminService.js"),
    import("../src/services/adminPortalSettingsService.js"),
    import("../src/services/reportBackfill.js"),
  ]);
  m = {
    Report,
    Strike,
    Admin,
    AuditLog,
    Notification,
    Setting,
    Employer,
    Worker,
    Job,
    ...reportSvc,
    ...appealSvc,
    ...jobSvc,
    ...adminReportSvc,
    ...adminWorkerSvc,
    ...adminAdminSvc,
    ...adminSettingsSvc,
    ...backfillSvc,
  };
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
  await assert.rejects(promise, (err: any) => {
    assert.equal(err.status, status, err.message);
    return true;
  });
};

const adminReq = (id, body, adminOverrides = {}) => ({
  params: { id: String(id) },
  body,
  ip: "127.0.0.1",
  get: () => "test-agent",
  admin: {
    _id: new mongoose.Types.ObjectId(),
    name: "Asha Admin",
    email: "asha@admin.test",
    accountType: "super_admin",
    status: "active",
    permissions: [],
    ...adminOverrides,
  },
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
  await m.updateReportStatus(adminReq(doc._id, { status: "rejected", note: "No action needed", reporterMessage: "We reviewed this report and closed it." }));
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
  await m.updateReportStatus(
    adminReq(doc._id, {
      status: "resolved",
      resolution: "Worker warned",
      reporterMessage: "Thank you, we took appropriate action.",
      subjectMessage: "Please follow our conduct rules going forward.",
    }),
  );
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

  await m.updateReportStatus(
    adminReq(d1._id, {
      status: "resolved",
      resolution: "Employer removed the fee",
      note: "Internal: called the employer",
      reporterMessage: "Thank you, we addressed the issue with the employer.",
      subjectMessage: "We reviewed the listing and resolved this report.",
    }),
  );
  await m.updateReportStatus(
    adminReq(d2._id, {
      status: "rejected",
      note: "No policy was broken",
      reporterMessage: "We reviewed this report and found no policy violation.",
      subjectMessage: "This report was closed with no action needed.",
    }),
  );

  const n1 = await m.Notification.find({ recipient: a.worker._id, type: "report_resolved" }).lean();
  assert.equal(n1.length, 1);
  assert.equal(n1[0].role, "worker");
  assert.equal(n1[0].message, "Thank you, we addressed the issue with the employer.");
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
  await rejectsWith(m.updateReportStatus(adminReq(d1._id, { status: "rejected", note: "Changed my mind", reporterMessage: "Closed", subjectMessage: "Closed" })), 409);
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
  await assert.doesNotReject(
    m.updateReportStatus(
      adminReq(legacy._id, {
        status: "resolved",
        resolution: "Handled earlier",
        reporterMessage: "Resolved earlier.",
        subjectMessage: "Closed earlier.",
      }),
    ),
  );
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
  await m.updateReportStatus(adminReq(doc._id, { status: "rejected", note: "Not enough to act on", reporterMessage: "We reviewed this report and could not take action." }));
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

  await m.updateReportStatus(
    adminReq(doc._id, {
      status: "resolved",
      resolution: "Warned",
      reporterMessage: "Thank you, the worker was warned.",
      subjectMessage: "Please arrive on time for confirmed jobs.",
    }),
  );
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
  assert.equal(Math.round((o.dueAt - (submittedAt as any)) / 3600000), 48); // high
  assert.equal(m.reportDto(o).isOverdue, true); // 5 days old, 48h deadline
  assert.equal((await m.Report.findById(done._id).lean()).dueAt, undefined); // closed reports are left alone
  assert.equal((await m.Report.findById(hasDue._id).lean()).dueAt.toISOString(), "2030-01-01T00:00:00.000Z");
  assert.equal(await m.backfillReportDueDates(), 0); // safe to run again
});

// ── Stage 1: roles, escalation, closing messages, super admin extras, disclosure, overdue ──

test("Stage 1: moderator preset can warn/dismiss/escalate but cannot suspend; admin preset can suspend", async (t) => {
  if (!ready) return t.skip(skipReason);
  process.env.ADMIN_JWT_SECRET ||= "test-admin-jwt-secret-with-more-than-32-chars";
  const modCreated = await m.createStaffAdmin(
    adminReq("new", { name: "Mod One", email: `mod-${uniq()}@admin.test`, password: "StrongPassword!123", preset: "moderator" }),
  );
  const admCreated = await m.createStaffAdmin(
    adminReq("new", { name: "Adm One", email: `adm-${uniq()}@admin.test`, password: "StrongPassword!123", preset: "admin" }),
  );
  assert.deepEqual(modCreated.permissions, ["reports.manage"]);
  assert.deepEqual(admCreated.permissions.sort(), ["jobs.manage", "reports.manage", "users.manage"]);

  const modActor = { _id: modCreated.id, name: modCreated.name, email: modCreated.email, accountType: "staff_admin", status: "active", permissions: modCreated.permissions };
  const admActor = { _id: admCreated.id, name: admCreated.name, email: admCreated.email, accountType: "staff_admin", status: "active", permissions: admCreated.permissions };

  const { w, job } = await setup();
  const r = await m.reportJob(String(job._id), w.id, "Unsafe workplace", "safety");
  const doc = await m.Report.findOne({ reference: r.reference });

  // Moderator cannot suspend account or job.
  await rejectsWith(m.actOnReport(adminReq(doc._id, { action: "suspend_account", reason: "Dangerous behavior", confirmation: true }, modActor)), 403);
  await rejectsWith(m.actOnReport(adminReq(doc._id, { action: "suspend_job", reason: "Dangerous job", confirmation: true }, modActor)), 403);

  // Moderator CAN warn and escalate.
  await assert.doesNotReject(m.actOnReport(adminReq(doc._id, { action: "warn", message: "Please fix safety gear immediately." }, modActor)));
  await assert.doesNotReject(m.escalateReport(adminReq(doc._id, { reason: "Needs suspension review" }, modActor)));

  // Escalation notifies admins with users.manage / jobs.manage.
  const seniorNotes = await m.Notification.find({ recipient: admCreated.id, role: "admin", type: "report_escalated" }).lean();
  assert.equal(seniorNotes.length, 1);

  // Escalated report rises to top of listReports.
  const other = await setup();
  await m.reportJob(String(other.job._id), other.w.id, "Later report", "spam");
  const list = await m.listReports({});
  assert.equal(list.data[0].reference, r.reference);
  assert.equal(list.data[0].isEscalated, true);

  // Admin preset CAN suspend the job.
  await assert.doesNotReject(m.actOnReport(adminReq(doc._id, { action: "suspend_job", reason: "Confirmed unsafe", confirmation: true }, admActor)));
});

test("Stage 1: closing messages are required appropriately and never leak internal notes", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e, worker } = await setup();
  const res = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Abused me", category: "harassment" });
  const doc = await m.Report.findOne({ reference: res.reference });

  // Missing reporterMessage is rejected.
  await rejectsWith(m.updateReportStatus(adminReq(doc._id, { status: "rejected", note: "INTERNAL: unverified claim" })), 400);

  // Undisclosed harassment report does NOT require subjectMessage.
  await assert.doesNotReject(
    m.updateReportStatus(
      adminReq(doc._id, {
        status: "rejected",
        note: "INTERNAL: spoke to witnesses privately",
        reporterMessage: "We reviewed your report carefully and closed it.",
      }),
    ),
  );
  const reporterView = await m.getMyReport(e, String(doc._id));
  assert.equal(reporterView.outcomeMessage, "We reviewed your report carefully and closed it.");
  assert.ok(!JSON.stringify(reporterView).includes("INTERNAL"));
  assert.equal((await m.listReportsAboutMe({ id: String(worker._id), role: "worker" })).total, 0);

  // Disclosed report DOES require subjectMessage.
  const s2 = await setup();
  const r2 = await m.createReport({ reporter: s2.e, targetType: "worker", targetId: String(s2.worker._id), reason: "No show", category: "no_show" });
  const doc2 = await m.Report.findOne({ reference: r2.reference });
  await rejectsWith(m.updateReportStatus(adminReq(doc2._id, { status: "resolved", resolution: "INTERNAL: warned worker", reporterMessage: "Resolved." })), 400);
  await assert.doesNotReject(
    m.updateReportStatus(
      adminReq(doc2._id, {
        status: "resolved",
        resolution: "INTERNAL: called worker",
        reporterMessage: "Thank you, we followed up with the worker.",
        subjectMessage: "Please confirm attendance before accepting work.",
      }),
    ),
  );
  const aboutMe = await m.listReportsAboutMe({ id: String(s2.worker._id), role: "worker" });
  assert.equal(aboutMe.reports[0].notices[0].message, "Please confirm attendance before accepting work.");
  assert.ok(!JSON.stringify(aboutMe).includes("INTERNAL"));
});

test("Stage 1: super admin can reopen, change category, and edit deadline hours; disclosure override works", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e, worker } = await setup();
  const staffActor = { _id: new mongoose.Types.ObjectId(), name: "Mod", email: "mod@t.test", accountType: "staff_admin", status: "active", permissions: ["reports.manage"] };

  // Super admin edits deadline hours in Setting.
  await m.updateSettings(
    adminReq("platform", {
      moderation: { reportDeadlineHours: { critical: 12, high: 24, medium: 48, low: 96 } },
    }),
  );

  const res = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Unsafe behaviour", category: "safety" });
  const doc = await m.Report.findOne({ reference: res.reference });
  assert.equal(Math.round((doc.dueAt - doc.submittedAt) / 3600000), 12);

  // Disclosure override reveals safety report with message.
  await m.discloseReport(adminReq(doc._id, { message: "We received a safety concern and want to hear from you." }));
  const about = await m.listReportsAboutMe({ id: String(worker._id), role: "worker" });
  assert.equal(about.total, 1);
  assert.equal(about.reports[0].notices[0].kind, "disclosure");

  // Staff admin cannot change category or reopen.
  await rejectsWith(m.changeReportCategory(adminReq(doc._id, { category: "spam" }, staffActor)), 403);

  // Super admin changes category to spam -> low priority, 96h deadline from submittedAt.
  const changed = await m.changeReportCategory(adminReq(doc._id, { category: "spam" }));
  assert.equal(changed.category, "spam");
  assert.equal(changed.priority, "low");
  assert.equal(Math.round(((new Date(changed.dueAt) as any) - doc.submittedAt) / 3600000), 96);

  // Close and reopen.
  await m.updateReportStatus(
    adminReq(doc._id, {
      status: "rejected",
      note: "Closed first",
      reporterMessage: "Closed.",
      subjectMessage: "Closed.",
    }),
  );
  await rejectsWith(m.reopenReport(adminReq(doc._id, { reason: "New evidence" }, staffActor)), 403);
  const reopened = await m.reopenReport(adminReq(doc._id, { reason: "New evidence received from user" }));
  assert.equal(reopened.status, "under_review");
  assert.ok(new Date(reopened.dueAt).getTime() > Date.now());
  assert.ok(await m.AuditLog.exists({ action: "report.reopened", targetId: doc._id }));
  assert.ok(await m.AuditLog.exists({ action: "report.category_changed", targetId: doc._id }));
  assert.ok(await m.AuditLog.exists({ action: "report.disclosed", targetId: doc._id }));
});

test("Stage 1: overdue alert job notifies admins once per report and keeps isOverdue flag", async (t) => {
  if (!ready) return t.skip(skipReason);
  const adminDoc = await m.Admin.create({
    name: "Alert Mod",
    email: `alert-${uniq()}@admin.test`,
    passwordHash: "x",
    accountType: "staff_admin",
    status: "active",
    permissions: ["reports.manage"],
  });
  const { w, job } = await setup();
  const r = await m.reportJob(String(job._id), w.id, "Overdue check", "fraud");
  const doc = await m.Report.findOne({ reference: r.reference });
  await m.Report.updateOne({ _id: doc._id }, { $set: { dueAt: new Date(Date.now() - 3600_000) } });

  const firstRun = await m.processOverdueReportAlerts();
  assert.ok(firstRun.alerted >= 1);
  const secondRun = await m.processOverdueReportAlerts();
  assert.equal(secondRun.alerted, 0);

  const notes = await m.Notification.find({ recipient: adminDoc._id, role: "admin", type: "report_overdue" }).lean();
  assert.equal(notes.filter((n) => n.message.includes(r.reference)).length, 1);
  assert.equal(m.reportDto(await m.Report.findById(doc._id).lean()).isOverdue, true);
});

// ── Stage 2: reporter & reported-person actions + security checks ────────────────────────

test("Stage 2: reporter add details, withdraw, and single re-review to a different admin", async (t) => {
  if (!ready) return t.skip(skipReason);
  const adm1 = await m.Admin.create({
    name: "Dismiss Admin",
    email: `d1-${uniq()}@admin.test`,
    passwordHash: "x",
    accountType: "staff_admin",
    status: "active",
    permissions: ["reports.manage"],
  });
  const adm2 = await m.Admin.create({
    name: "Second Admin",
    email: `d2-${uniq()}@admin.test`,
    passwordHash: "x",
    accountType: "staff_admin",
    status: "active",
    permissions: ["reports.manage"],
  });
  const { w, e, job } = await setup();
  const r = await m.reportJob(String(job._id), w.id, "Misleading pay");
  const doc = await m.Report.findOne({ reference: r.reference });

  // Another user cannot add details or withdraw someone else's report (404).
  await rejectsWith(m.addMyReportDetails(e, String(doc._id), { text: "Trying to hijack" }), 404);
  await rejectsWith(m.withdrawMyReport(e, String(doc._id), {}), 404);

  // Reporter adds details (visible to admins only, not in reporter updates).
  const det = await m.addMyReportDetails(w, String(doc._id), { text: "He asked for 500 upfront on phone" });
  assert.ok(!det.report.updates.some((u) => JSON.stringify(u).includes("500 upfront")));
  const adminView = await m.getReportDetail(String(doc._id));
  assert.ok(adminView.timeline.some((entry) => entry.action === "reporter_details" && entry.detail.includes("500 upfront")));

  // Dismiss by adm1, then reporter requests re-review once -> goes to adm2 and blocks adm1.
  await m.updateReportStatus(
    adminReq(doc._id, {
      status: "rejected",
      note: "Not enough proof",
      reporterMessage: "Closed for now.",
      subjectMessage: "Closed.",
    }, { _id: adm1._id, name: adm1.name, email: adm1.email, accountType: "staff_admin", permissions: ["reports.manage"] }),
  );
  const reRev = await m.requestReportReReview(w, String(doc._id), { reason: "Please check my added details" });
  assert.equal(reRev.report.status, "under_review");
  assert.equal(reRev.report.canRequestReReview, false);

  // Second re-review returns 409.
  await rejectsWith(m.requestReportReReview(w, String(doc._id), { reason: "Again" }), 409);

  // Dismissing admin (adm1) cannot handle the re-review (403); adm2 can.
  await rejectsWith(
    m.updateReportStatus(
      adminReq(doc._id, { status: "resolved", resolution: "Reviewed", reporterMessage: "Resolved.", subjectMessage: "Resolved." },
        { _id: adm1._id, name: adm1.name, email: adm1.email, accountType: "staff_admin", permissions: ["reports.manage"] }),
    ),
    403,
  );
  // Reporter withdraws while open -> frees openKey, keeps report, notifies disclosed subject.
  const withdrawn = await m.withdrawMyReport(w, String(doc._id), { reason: "Resolved directly" });
  assert.equal(withdrawn.report.status, "rejected");
  assert.equal(withdrawn.report.outcome, "withdrawn");
  assert.equal((await m.Report.findById(doc._id).lean()).openKey, undefined);
  await rejectsWith(m.addMyReportDetails(w, String(doc._id), { text: "Too late" }), 409);
  await rejectsWith(m.withdrawMyReport(w, String(doc._id), {}), 409);
});

test("Stage 2: reported person reply (disclosed + under review, 1 edit/24h, never visible to reporter) and job fixed", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { w, e, worker, employer, job } = await setup();
  // Undisclosed harassment report: reported worker cannot reply (404).
  const har = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Verbal threats", category: "harassment" });
  const harDoc = await m.Report.findOne({ reference: har.reference });
  await rejectsWith(m.replyToReportAboutMe(w, String(harDoc._id), { text: "That did not happen" }), 404);

  // Admin "ask for their side" discloses and moves to under_review.
  await m.askSubjectSide(adminReq(harDoc._id, { message: "Please share your side of this report." }));
  const workerNotifiedBefore = await m.Notification.countDocuments({ recipient: employer._id });

  // Worker replies once and edits once within 24h; second edit -> 409.
  const r1 = await m.replyToReportAboutMe(w, String(harDoc._id), { text: "I left the site because safety gear was missing." });
  assert.equal(r1.report.reply.canEdit, true);
  const r2 = await m.replyToReportAboutMe(w, String(harDoc._id), { text: "Edited: I left early after informing the supervisor." });
  assert.equal(r2.report.reply.canEdit, false);
  await rejectsWith(m.replyToReportAboutMe(w, String(harDoc._id), { text: "Third edit should fail" }), 409);

  // Reporter NEVER sees the reply and gets NO notification for it.
  const reporterDetail = await m.getMyReport(e, String(harDoc._id));
  const reporterList = await m.listMyReports(e);
  assert.ok(!JSON.stringify(reporterDetail).includes("informing the supervisor"));
  assert.ok(!JSON.stringify(reporterList).includes("informing the supervisor"));
  assert.equal("reply" in reporterDetail, false);
  assert.equal("subjectReply" in reporterDetail, false);
  assert.equal(await m.Notification.countDocuments({ recipient: employer._id }), workerNotifiedBefore);

  // Admin detail DOES see the reply.
  const admDetail = await m.getReportDetail(String(harDoc._id));
  assert.equal(admDetail.subjectReply.text, "Edited: I left early after informing the supervisor.");

  // Job report: employer marks fixed -> stays open (no auto-close), admins see it; non-job report -> 400.
  await rejectsWith(m.markReportedJobFixed(w, String(harDoc._id), { note: "Not a job" }), 400);
  const jobRep = await m.reportJob(String(job._id), w.id, "Wrong salary posted", "wrong_info");
  const jobDoc = await m.Report.findOne({ reference: jobRep.reference });
  // Cannot reply while status is still "open" (must be under_review -> 409).
  await rejectsWith(m.replyToReportAboutMe(e, String(jobDoc._id), { text: "Too early to reply" }), 409);
  const fixed = await m.markReportedJobFixed(e, String(jobDoc._id), { note: "Updated salary to 800/day." });
  assert.equal(fixed.report.status, "open");
  assert.equal(fixed.report.jobFixedNote, "Updated salary to 800/day.");

  // Closing blocks reply, mark-fixed, and add-details with 409.
  await m.updateReportStatus(
    adminReq(jobDoc._id, { status: "resolved", resolution: "Verified fix", reporterMessage: "Salary fixed.", subjectMessage: "Thanks for fixing." }),
  );
  await rejectsWith(m.replyToReportAboutMe(e, String(jobDoc._id), { text: "After close" }), 409);
  await rejectsWith(m.markReportedJobFixed(e, String(jobDoc._id), { note: "After close" }), 409);
});

// ── Stage 3: evidence uploads, EXIF strip, access control ────────────────────────────────

test("Stage 3: evidence upload limits, wrong type rejected, absent from reported view, access-controlled URLs", async (t) => {
  if (!ready) return t.skip(skipReason);
  const [{ default: app }, { signWorkerToken, signEmployerToken }, { signAdminAccessToken }, { default: AdminSession }]: any = await Promise.all([
    import("../src/app.js"),
    import("../src/utils/token.js"),
    import("../src/utils/adminToken.js"),
    import("../src/models/AdminSession.js"),
  ]);

  const exif = Buffer.from("Exif\x00\x00GPS=19.99,73.78", "latin1");
  const app1 = Buffer.alloc(4 + exif.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(2 + exif.length, 2);
  exif.copy(app1, 4);
  const jpegBytes = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    app1,
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xaa, 0xff, 0xd9]),
  ]);
  const jpegDataUrl = `data:image/jpeg;base64,${jpegBytes.toString("base64")}`;

  const { w, e, worker, employer, job } = await setup();

  // Wrong type rejected on create
  await rejectsWith(
    m.createReport({
      reporter: w,
      targetType: "job",
      targetId: String(job._id),
      reason: "Fake job",
      attachments: [{ name: "evil.svg", dataUrl: `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}` }],
    }),
    400,
  );

  // Create with 2 photos, add 1 more on details, reject 4th
  const created = await m.createReport({
    reporter: w,
    targetType: "job",
    targetId: String(job._id),
    reason: "Fake photo on job",
    attachments: [
      { name: "one.jpg", dataUrl: jpegDataUrl },
      { name: "two.jpg", dataUrl: jpegDataUrl },
    ],
  });
  const doc = await m.Report.findOne({ reference: created.reference }).lean();
  assert.equal(doc.attachments.length, 2);

  await m.addMyReportDetails(w, String(doc._id), {
    text: "Third photo attached",
    attachments: [{ name: "three.jpg", dataUrl: jpegDataUrl }],
  });
  await rejectsWith(
    m.addMyReportDetails(w, String(doc._id), {
      text: "Fourth photo should fail",
      attachments: [{ name: "four.jpg", dataUrl: jpegDataUrl }],
    }),
    400,
  );

  // Reporter's own view has attachments; reported person's view has NO attachments or urls.
  const myView = await m.getMyReport(w, String(doc._id));
  assert.equal(myView.attachments.length, 3);
  const about = await m.listReportsAboutMe(e);
  assert.equal(about.total, 1);
  assert.equal("attachments" in about.reports[0], false);
  assert.ok(!JSON.stringify(about).includes("/evidence/"));

  // Access control over HTTP
  const reportsAdmin = await m.Admin.create({
    name: "Mod Viewer",
    email: `modview-${uniq()}@admin.test`,
    passwordHash: "x",
    accountType: "staff_admin",
    status: "active",
    permissions: ["reports.manage"],
  });
  const jobsOnlyAdmin = await m.Admin.create({
    name: "Jobs Only",
    email: `jobs-${uniq()}@admin.test`,
    passwordHash: "x",
    accountType: "staff_admin",
    status: "active",
    permissions: ["jobs.manage"],
  });
  const s1 = await AdminSession.create({
    admin: reportsAdmin._id,
    refreshTokenHash: uniq() + uniq(),
    csrfHash: uniq() + uniq(),
    tokenVersion: 0,
    expiresAt: new Date(Date.now() + 3600_000),
    absoluteExpiresAt: new Date(Date.now() + 3600_000),
  });
  const s2 = await AdminSession.create({
    admin: jobsOnlyAdmin._id,
    refreshTokenHash: uniq() + uniq(),
    csrfHash: uniq() + uniq(),
    tokenVersion: 0,
    expiresAt: new Date(Date.now() + 3600_000),
    absoluteExpiresAt: new Date(Date.now() + 3600_000),
  });

  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    const reporterUrl = myView.attachments[0].url;
    const adminUrl = m.reportDto(await m.Report.findById(doc._id).lean()).attachments[0].url;

    // Unauthenticated -> 401
    assert.equal((await fetch(base + reporterUrl)).status, 401);
    assert.equal((await fetch(base + adminUrl)).status, 401);

    // Reported employer cannot access reporter's evidence URL -> 404
    const empToken = signEmployerToken(employer);
    assert.equal((await fetch(base + reporterUrl, { headers: { Authorization: `Bearer ${empToken}` } })).status, 404);

    // Reporter can access their own evidence URL -> 200 with EXIF stripped
    const wToken = signWorkerToken(worker);
    const okUser = await fetch(base + reporterUrl, { headers: { Authorization: `Bearer ${wToken}` } });
    assert.equal(okUser.status, 200);
    assert.equal(okUser.headers.get("x-content-type-options"), "nosniff");
    const bodyBuf = Buffer.from(await okUser.arrayBuffer());
    assert.ok(!bodyBuf.includes(Buffer.from("GPS=19.99")));

    // Admin without reports.manage -> 403
    const jobsToken = signAdminAccessToken({ adminId: jobsOnlyAdmin._id, sessionId: s2._id, tokenVersion: 0 });
    assert.equal((await fetch(base + adminUrl, { headers: { Cookie: `hm_admin_at=${jobsToken}` } })).status, 403);

    // Admin with reports.manage -> 200
    const modToken = signAdminAccessToken({ adminId: reportsAdmin._id, sessionId: s1._id, tokenVersion: 0 });
    const okAdmin = await fetch(base + adminUrl, { headers: { Cookie: `hm_admin_at=${modToken}` } });
    assert.equal(okAdmin.status, 200);
  } finally {
    server.close();
  }
});

// ── Stage 4: strikes, temporary suspensions, enforcement ladder & appeals ─────────────────

test("Stage 4: 3 strikes in 90 days flags for review without auto-suspending; expired strikes do not count", async (t) => {
  if (!ready) return t.skip(skipReason);
  const adm = await m.Admin.create({
    name: "Strike Admin",
    email: `str-${uniq()}@admin.test`,
    passwordHash: "x",
    accountType: "staff_admin",
    status: "active",
    permissions: ["reports.manage", "users.manage"],
  });
  const { worker } = await setup();
  // One already-expired strike should not count toward the 3 active strikes.
  await m.Strike.create({
    accountType: "worker",
    accountId: worker._id,
    reportRef: "RPT-OLD-EXP",
    createdAt: new Date(Date.now() - 100 * 86400_000),
    expiresAt: new Date(Date.now() - 10 * 86400_000),
  });

  for (let i = 1; i <= 3; i += 1) {
    const emp = (await setup()).e;
    const rep = await m.createReport({ reporter: emp, targetType: "worker", targetId: String(worker._id), reason: `Issue ${i}` });
    const doc = await m.Report.findOne({ reference: rep.reference });
    await m.actOnReport(adminReq(doc._id, { action: "warn", message: `Warning number ${i} for conduct.` }, { _id: adm._id, accountType: "staff_admin", permissions: ["reports.manage"] }));
  }

  const freshWorker = await m.Worker.findById(worker._id).lean();
  assert.equal(freshWorker.status, "active", "3 strikes must NEVER auto-suspend");
  const workerProfile = await m.getWorkerDetail(String(worker._id));
  assert.equal(workerProfile.strikes.activeCount, 3);
  assert.equal(workerProfile.strikes.reviewFlag, true);
  assert.ok(await m.Notification.exists({ recipient: adm._id, role: "admin", type: "account_three_strikes" }));
});

test("Stage 4: temporary suspension auto-expires and guard respects suspendedUntil directly", async (t) => {
  if (!ready) return t.skip(skipReason);
  const [{ resolveIdentity }, { signWorkerToken }] = await Promise.all([
    import("../src/middleware/authenticate.js"),
    import("../src/utils/token.js"),
  ]);
  const { e, worker } = await setup();
  const rep = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Repeated no-show" });
  const doc = await m.Report.findOne({ reference: rep.reference });

  await m.actOnReport(adminReq(doc._id, { action: "suspend_account", duration: "7d", reason: "7 day timeout for no-shows", confirmation: true }));
  const suspendedWorker = await m.Worker.findById(worker._id).lean();
  assert.equal(suspendedWorker.status, "suspended");
  assert.ok(suspendedWorker.suspendedUntil);
  assert.equal(Math.round((suspendedWorker.suspendedUntil - suspendedWorker.suspendedAt) / 86400_000), 7);

  // Active temp suspension blocks identity
  const token = signWorkerToken(suspendedWorker);
  assert.equal((await resolveIdentity(token)).suspended, true);

  // Simulate expiry BEFORE the scheduled job runs: guard checks suspendedUntil directly -> not blocked!
  await m.Worker.updateOne({ _id: worker._id }, { $set: { suspendedUntil: new Date(Date.now() - 60_000) } });
  assert.equal((await resolveIdentity(token)).suspended, false);

  // Scheduled job restores account, writes audit entry, and notifies worker
  const res = await m.processExpiredSuspensions();
  assert.ok(res.restored >= 1);
  const restored = await m.Worker.findById(worker._id).lean();
  assert.equal(restored.status, "active");
  assert.equal(restored.suspendedUntil, undefined);
  assert.ok(await m.AuditLog.exists({ action: "worker.suspension_expired", targetId: worker._id }));
  assert.ok(await m.Notification.exists({ recipient: worker._id, type: "suspension_expired" }));
});

test("Stage 4: appeals extended to warnings and job suspensions; same admin blocked (403); approved warning removes strike", async (t) => {
  if (!ready) return t.skip(skipReason);
  const adminA = { _id: new mongoose.Types.ObjectId(), name: "Admin A", email: "a@admin.test", accountType: "staff_admin", status: "active", permissions: ["reports.manage", "jobs.manage", "users.manage"] };
  const adminB = { _id: new mongoose.Types.ObjectId(), name: "Admin B", email: "b@admin.test", accountType: "staff_admin", status: "active", permissions: ["reports.manage", "jobs.manage", "users.manage"] };

  const { w, e, worker, employer, job } = await setup();
  // 1) Warning appeal -> same admin (adminA) gets 403; adminB approves -> strike removed!
  const rep1 = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Late to site" });
  const doc1 = await m.Report.findOne({ reference: rep1.reference });
  await m.actOnReport(adminReq(doc1._id, { action: "warn", message: "Please arrive on time." }, adminA));
  assert.equal((await m.Strike.countDocuments({ accountId: worker._id, removedAt: null })), 1);

  const warnAppeal = await m.submitAppeal({ role: "worker" }, worker, {
    kind: "warning",
    reportId: String(doc1._id),
    message: "I informed the employer on phone that morning about traffic.",
  });
  const warnAppealDoc = await m.Report.findOne({ reference: warnAppeal.reference });

  // Same admin who warned cannot decide the appeal (403)
  await rejectsWith(m.decideAppeal(adminReq(warnAppealDoc._id, { decision: "approve", message: "Self approve", confirmation: true }, adminA)), 403);

  // Different admin approves -> strike is removed
  await m.decideAppeal(adminReq(warnAppealDoc._id, { decision: "approve", message: "Verified message, strike removed.", confirmation: true }, adminB));
  assert.equal(await m.Strike.countDocuments({ accountId: worker._id, removedAt: null }), 0);
  assert.ok(await m.AuditLog.exists({ action: "strike.removed", targetId: worker._id }));

  // 2) Job suspension appeal -> adminB approves -> job restored
  const rep2 = await m.reportJob(String(job._id), w.id, "Bad info");
  const doc2 = await m.Report.findOne({ reference: rep2.reference });
  await m.actOnReport(adminReq(doc2._id, { action: "suspend_job", reason: "Needs fix", confirmation: true }, adminA));
  assert.equal((await m.Job.findById(job._id).lean()).moderationStatus, "suspended");

  const jobAppeal = await m.submitAppeal({ role: "employer" }, employer, {
    kind: "job_suspension",
    reportId: String(doc2._id),
    message: "We fixed all job details and pay rate clearly now.",
  });
  const jobAppealDoc = await m.Report.findOne({ reference: jobAppeal.reference });
  await rejectsWith(m.decideAppeal(adminReq(jobAppealDoc._id, { decision: "approve", confirmation: true }, adminA)), 403);
  await m.decideAppeal(adminReq(jobAppealDoc._id, { decision: "approve", message: "Job restored.", confirmation: true }, adminB));
  assert.equal((await m.Job.findById(job._id).lean()).moderationStatus, "approved");

  // 3) Appeal window enforcement: expired notice cannot be appealed (409)
  const s3 = await setup();
  const rep3 = await m.createReport({ reporter: s3.e, targetType: "worker", targetId: String(s3.worker._id), reason: "Old issue" });
  const doc3 = await m.Report.findOne({ reference: rep3.reference });
  await m.actOnReport(adminReq(doc3._id, { action: "warn", message: "Older warning message." }, adminA));
  await m.Report.updateOne({ _id: doc3._id }, { $set: { "subjectNotices.0.at": new Date(Date.now() - 20 * 86400_000) } });
  await rejectsWith(
    m.submitAppeal({ role: "worker" }, s3.worker, { kind: "warning", reportId: String(doc3._id), message: "Trying to appeal after the 14 day window closed." }),
    409,
  );
});

// ── Stage 5: anti-abuse flags (serial reporter & retaliation, flags only) ─────────────────

test("Stage 5: serial reporter threshold boundaries, no auto-punish, and absent from user views", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { e } = await setup();

  // File 4 dismissed reports -> NOT flagged yet (< 5 reports).
  for (let i = 0; i < 4; i += 1) {
    const w = (await setup()).worker;
    const r = await m.createReport({ reporter: e, targetType: "worker", targetId: String(w._id), reason: `Issue ${i}` });
    const d = await m.Report.findOne({ reference: r.reference });
    await m.updateReportStatus(adminReq(d._id, { status: "rejected", note: "Unfounded", reporterMessage: "Closed.", subjectMessage: "Closed." }));
  }
  const w5 = (await setup()).worker;
  const r5 = await m.createReport({ reporter: e, targetType: "worker", targetId: String(w5._id), reason: "Fifth check" });
  const d5 = await m.Report.findOne({ reference: r5.reference }).lean();
  assert.equal((d5.flags || []).length, 0);

  // Dismiss the 5th -> now 5 reports, 100% dismissed -> 6th report (even safety!) is flagged AND keeps critical priority.
  await m.updateReportStatus(adminReq(d5._id, { status: "rejected", note: "Unfounded 5", reporterMessage: "Closed.", subjectMessage: "Closed." }));
  const w6 = (await setup()).worker;
  const r6 = await m.createReport({ reporter: e, targetType: "worker", targetId: String(w6._id), reason: "Safety concern", category: "safety" });
  const d6 = await m.Report.findOne({ reference: r6.reference }).lean();
  assert.equal(d6.priority, "critical", "serial reporter flag must NEVER reduce priority");
  assert.ok(d6.flags.some((f) => f.type === "serial_reporter"));
  assert.ok(d6.timeline.some((t) => t.action === "flag:serial_reporter"));

  // Filterable in admin list and visible in admin detail.
  const filtered = await m.listReports({ flag: "serial_reporter" });
  assert.ok(filtered.data.some((row) => row.reference === r6.reference));

  // Completely absent from reporter & reported views.
  const myView = await m.getMyReport(e, String(d6._id));
  const myList = await m.listMyReports(e);
  const about = await m.listReportsAboutMe({ id: String(w6._id), role: "worker" });
  for (const payload of [r6, myView, myList, about]) {
    const json = JSON.stringify(payload);
    assert.ok(!json.includes("serial_reporter"));
    assert.ok(!json.includes("dismissed"));
    assert.equal("flags" in (payload || {}), false);
  }
});

test("Stage 5: retaliation 14-day window boundary and absent from reporter/reported views", async (t) => {
  if (!ready) return t.skip(skipReason);
  const { w, e, worker, employer } = await setup();

  // Closed report filed by employer against worker 15 days ago -> outside 14-day window -> NOT retaliation.
  const old = await m.createReport({ reporter: e, targetType: "worker", targetId: String(worker._id), reason: "Old complaint" });
  const oldDoc = await m.Report.findOne({ reference: old.reference });
  await m.updateReportStatus(adminReq(oldDoc._id, { status: "rejected", note: "Old close", reporterMessage: "Closed.", subjectMessage: "Closed." }));
  await m.Report.updateOne({ _id: oldDoc._id }, { $set: { submittedAt: new Date(Date.now() - 15 * 86400_000) } });

  const workerRep1 = await m.createReport({ reporter: w, targetType: "employer", targetId: String(employer._id), reason: "Late payment" });
  const wd1 = await m.Report.findOne({ reference: workerRep1.reference }).lean();
  assert.equal((wd1.flags || []).length, 0);

  // New scenario: employer filed a closed report 13 days ago -> within 14-day window -> flagged as possible_retaliation.
  const s2 = await setup();
  const recent = await m.createReport({ reporter: s2.e, targetType: "worker", targetId: String(s2.worker._id), reason: "Recent complaint" });
  const recentDoc = await m.Report.findOne({ reference: recent.reference });
  await m.updateReportStatus(adminReq(recentDoc._id, { status: "rejected", note: "Closed", reporterMessage: "Closed.", subjectMessage: "Closed." }));
  await m.Report.updateOne({ _id: recentDoc._id }, { $set: { submittedAt: new Date(Date.now() - 13 * 86400_000) } });

  const workerRep2 = await m.createReport({ reporter: s2.w, targetType: "employer", targetId: String(s2.employer._id), reason: "Retaliatory filing" });
  const wd2 = await m.Report.findOne({ reference: workerRep2.reference }).lean();
  assert.ok(wd2.flags.some((f) => f.type === "possible_retaliation"));
  assert.ok(wd2.timeline.some((t) => t.action === "flag:possible_retaliation"));

  const retList = await m.listReports({ flag: "possible_retaliation" });
  assert.ok(retList.data.some((row) => row.reference === workerRep2.reference));

  // Absent from reporter & reported views.
  const myView = await m.getMyReport(s2.w, String(wd2._id));
  const about = await m.listReportsAboutMe(s2.e);
  for (const payload of [workerRep2, myView, about]) {
    const json = JSON.stringify(payload);
    assert.ok(!json.includes("possible_retaliation"));
    assert.ok(!json.includes("retaliation"));
  }
});
