import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

const URI = process.env.MONGO_TEST_URI;
const skip = URI ? false : "set MONGO_TEST_URI to a disposable MongoDB database to run these tests";

process.env.MONGODB_URI ||= "mongodb://localhost:27017/unused";
process.env.JWT_SECRET ||= "test-secret";

let m; // { mongoose, Announcement, Notification, Worker, Employer, JarvisEvent, Setting, AuditLog, JobLock, svc, retention, scheduler }
const DAY = 24 * 60 * 60 * 1000;
const uniq = () => Math.random().toString(36).slice(2, 8);
const phone = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

before(async () => {
  if (!URI) return;
  const { default: mongoose } = await import("mongoose");
  await mongoose.connect(URI);
  const [Announcement, Notification, Worker, Employer, JarvisEvent, Setting, AuditLog, JobLock, svc, retention, scheduler] =
    await Promise.all([
      import("../src/models/Announcement.js").then((x) => x.default),
      import("../src/models/Notification.js").then((x) => x.default),
      import("../src/models/Worker.js").then((x) => x.default),
      import("../src/models/Employer.js").then((x) => x.default),
      import("../src/models/JarvisEvent.js").then((x) => x.default),
      import("../src/models/Setting.js").then((x) => x.default),
      import("../src/models/AuditLog.js").then((x) => x.default),
      import("../src/models/JobLock.js").then((x) => x.default),
      import("../src/services/adminPortalAnnouncementService.js"),
      import("../src/services/telemetryRetentionService.js"),
      import("../src/services/scheduler.js"),
    ]);
  await Promise.all([Announcement.init(), Notification.init(), JobLock.init()]);
  m = { mongoose, Announcement, Notification, Worker, Employer, JarvisEvent, Setting, AuditLog, JobLock, svc, retention, scheduler };
});

after(async () => {
  if (!URI) return;
  await m.mongoose.connection.dropDatabase();
  await m.mongoose.disconnect();
});

beforeEach(async () => {
  if (!URI) return;
  await Promise.all([
    m.Announcement.deleteMany({}),
    m.Notification.deleteMany({}),
    m.Worker.deleteMany({}),
    m.Employer.deleteMany({}),
    m.JarvisEvent.deleteMany({}),
    m.Setting.deleteMany({}),
    m.AuditLog.deleteMany({}),
    m.JobLock.deleteMany({}),
  ]);
});

const seedAccounts = async () => {
  const worker = await m.Worker.create({ name: "Worker", phone: phone() });
  const employer = await m.Employer.create({ companyName: "Co", email: `${uniq()}@t.test`, password: "x" });
  return { worker, employer };
};

// Bypasses the "must be in the future" API rule, as a time-travelled schedule would.
const scheduled = (over = {}) =>
  m.Announcement.create({
    title: "Maintenance tonight",
    body: "The platform will be briefly unavailable tonight.",
    audience: "all",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 60_000),
    ...over,
  });

const event = (daysAgo, over = {}) => ({
  language: "English",
  userType: "worker",
  inputMode: "text",
  intent: "conversation",
  success: true,
  responseTimeMs: 100,
  occurredAt: new Date(Date.now() - daysAgo * DAY),
  ...over,
});

test("due scheduled announcement is published and delivered; others are untouched", { skip }, async () => {
  const { worker, employer } = await seedAccounts();
  const due = await scheduled();
  const future = await scheduled({ title: "Later", scheduledAt: new Date(Date.now() + DAY) });
  const draft = await scheduled({ title: "Draft one", status: "draft" });

  const result = await m.svc.processDueAnnouncements();
  assert.deepEqual(result, { published: 1, failed: 0 });

  const after = await m.Announcement.findById(due._id).lean();
  assert.equal(after.status, "published");
  assert.ok(after.publishedAt);
  assert.equal(after.delivery.status, "sent");
  assert.equal(after.publishClaim.by, "");
  assert.equal(await m.Notification.countDocuments({ recipient: worker._id, type: "announcement" }), 1);
  assert.equal(await m.Notification.countDocuments({ recipient: employer._id, type: "announcement" }), 1);
  assert.equal((await m.Announcement.findById(future._id).lean()).status, "scheduled");
  assert.equal((await m.Announcement.findById(draft._id).lean()).status, "draft");

  const audit = await m.AuditLog.find({ action: "announcement.published" }).lean();
  assert.equal(audit.length, 1);
  assert.equal(audit[0].actorName, "System");
  assert.equal(audit[0].details.auto, true);
});

test("running the job again does not publish or notify twice", { skip }, async () => {
  await seedAccounts();
  await scheduled();
  await m.svc.processDueAnnouncements();
  const second = await m.svc.processDueAnnouncements();
  assert.deepEqual(second, { published: 0, failed: 0 });
  assert.equal(await m.Notification.countDocuments({ type: "announcement" }), 2);
  assert.equal(await m.AuditLog.countDocuments({ action: "announcement.published" }), 1);
});

test("two instances running at once publish each announcement exactly once", { skip }, async () => {
  await seedAccounts();
  await Promise.all([scheduled({ title: "A one" }), scheduled({ title: "B two" }), scheduled({ title: "C three" })]);
  const runs = await Promise.all([
    m.svc.processDueAnnouncements({ owner: "instance-1" }),
    m.svc.processDueAnnouncements({ owner: "instance-2" }),
    m.svc.processDueAnnouncements({ owner: "instance-3" }),
  ]);
  assert.equal(runs.reduce((n, r) => n + r.published, 0), 3);
  assert.equal(await m.AuditLog.countDocuments({ action: "announcement.published" }), 3);
  assert.equal(await m.Announcement.countDocuments({ status: "published" }), 3);
});

test("an announcement claimed by a live instance is skipped; a stale claim is retaken", { skip }, async () => {
  await seedAccounts();
  const a = await scheduled({ publishClaim: { by: "other", at: new Date() } });
  assert.deepEqual(await m.svc.processDueAnnouncements(), { published: 0, failed: 0 });
  assert.equal((await m.Announcement.findById(a._id).lean()).status, "scheduled");

  await m.Announcement.updateOne({ _id: a._id }, { $set: { "publishClaim.at": new Date(Date.now() - 30 * 60_000) } });
  assert.deepEqual(await m.svc.processDueAnnouncements(), { published: 1, failed: 0 });
  assert.equal((await m.Announcement.findById(a._id).lean()).status, "published");
});

test("an announcement archived while being published is not resurrected", { skip }, async () => {
  const a = await scheduled();
  await m.Announcement.updateOne({ _id: a._id }, { $set: { status: "archived" } });
  assert.deepEqual(await m.svc.processDueAnnouncements(), { published: 0, failed: 0 });
  assert.equal((await m.Announcement.findById(a._id).lean()).status, "archived");
});

test("JarvisEvent older than the retention setting is deleted, newer kept", { skip }, async () => {
  await m.Setting.create({ key: "platform", jarvis: { analyticsRetentionDays: 30 } });
  await m.JarvisEvent.insertMany([event(45), event(31), event(29), event(1)]);

  const result = await m.retention.purgeExpiredJarvisEvents();
  assert.equal(result.retentionDays, 30);
  assert.equal(result.deleted, 2);
  const left = await m.JarvisEvent.find().lean();
  assert.equal(left.length, 2);
  assert.ok(left.every((e) => e.occurredAt.getTime() > Date.now() - 30 * DAY));
});

test("retention follows a changed setting and defaults to 90 days without one", { skip }, async () => {
  await m.JarvisEvent.insertMany([event(120), event(100), event(60)]);
  assert.equal(await m.retention.getJarvisRetentionDays(), 90);
  assert.equal((await m.retention.purgeExpiredJarvisEvents()).deleted, 2);

  await m.Setting.create({ key: "platform", jarvis: { analyticsRetentionDays: 730 } });
  await m.JarvisEvent.insertMany([event(500)]);
  assert.equal((await m.retention.purgeExpiredJarvisEvents()).deleted, 0);
  assert.equal(await m.JarvisEvent.countDocuments(), 2);
});

test("retention deletes across several batches", { skip }, async () => {
  const rows = Array.from({ length: 5200 }, () => event(200));
  await m.JarvisEvent.insertMany(rows);
  await m.JarvisEvent.create(event(1));
  const result = await m.retention.purgeExpiredJarvisEvents();
  assert.equal(result.deleted, 5200);
  assert.equal(await m.JarvisEvent.countDocuments(), 1);
});

test("only one instance can hold a job lock; it frees on release and on expiry", { skip }, async () => {
  const { acquireLock, releaseLock } = m.scheduler;
  const results = await Promise.all(
    ["a", "b", "c", "d", "e"].map((owner) => acquireLock("job-x", 60_000, owner)),
  );
  assert.equal(results.filter(Boolean).length, 1);
  const winner = ["a", "b", "c", "d", "e"][results.indexOf(true)];
  assert.equal(await acquireLock("job-x", 60_000, "late"), false);
  assert.equal(await m.JobLock.countDocuments({ name: "job-x" }), 1);

  await releaseLock("job-x", { owner: "not-the-owner" });
  assert.equal(await acquireLock("job-x", 60_000, "late"), false, "a non-owner cannot release");

  await releaseLock("job-x", { owner: winner });
  assert.equal(await acquireLock("job-x", 60_000, "next"), true);

  await m.JobLock.updateOne({ name: "job-x" }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
  assert.equal(await acquireLock("job-x", 60_000, "after-expiry"), true);
});

test("scheduler with the real DB lock runs both jobs end-to-end once across two instances", { skip }, async () => {
  await seedAccounts();
  await scheduled();
  await m.JarvisEvent.insertMany([event(400), event(1)]);

  const makeInstance = (owner) =>
    m.scheduler.createScheduler({
      owner,
      log: { log() {}, error() {} },
      jobs: m.scheduler.defaultJobs(),
      initialDelayMs: 1,
    });
  const a = makeInstance("inst-a");
  const b = makeInstance("inst-b");
  const jobs = m.scheduler.defaultJobs();
  const outcomes = await Promise.all(jobs.flatMap((job) => [a.runJob(job), b.runJob(job)]));
  assert.ok(outcomes.every((o) => o === "ok" || o === "locked"), outcomes.join());
  assert.ok(outcomes.includes("ok"));

  assert.equal((await m.Announcement.findOne().lean()).status, "published");
  assert.equal(await m.JarvisEvent.countDocuments(), 1);
  const lock = await m.JobLock.findOne({ name: "announcements.publish-due" }).lean();
  assert.ok(lock.lastRunAt);
  assert.equal(lock.lastError, "");
});
