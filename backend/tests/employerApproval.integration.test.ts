import test, { before, after } from "node:test";
import assert from "node:assert/strict";

// Same harness as reports.integration.test.js: MONGO_TEST_URI, else an in-memory
// MongoDB (mongodb-memory-server), else skip.
process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/hiremate-test";
process.env.JWT_SECRET ||= "test-only-secret-that-is-long-enough-for-unit-tests";

let mongoose;
let memory;
let ready = false;
let skipReason = "";
let m;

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
  const [{ default: Employer }, { default: Setting }, { default: Notification }, { default: AuditLog }, { default: VerificationDocument }, jobSvc, authSvc, adminSvc, empSvc] =
    await Promise.all([
      import("../src/models/Employer.js"),
      import("../src/models/Setting.js"),
      import("../src/models/Notification.js"),
      import("../src/models/AuditLog.js"),
      import("../src/models/VerificationDocument.js"),
      import("../src/services/jobService.js"),
      import("../src/services/employerAuthService.js"),
      import("../src/services/adminPortalEmployerService.js"),
      import("../src/services/employerService.js"),
    ]);
  m = { Employer, Setting, Notification, AuditLog, VerificationDocument, ...jobSvc, ...authSvc, ...adminSvc, ...empSvc };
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
const jobFields = () => ({ jobTitle: "Mason", location: "Nashik", salary: 800, skills: "Mason", summary: "", vacancies: 1 });
const setApproval = (on) =>
  m.Setting.findOneAndUpdate(
    { key: "platform" },
    { $set: { "moderation.requireApprovalForNewEmployers": on } },
    { upsert: true },
  );
const register = async () => {
  const s = await m.registerEmployer({ companyName: `Co ${uniq()}`, email: `${uniq()}@t.test`, password: "secret123" });
  return s.employer;
};
const completeEmployerProfileForApproval = async (empId) => {
  await m.updateEmployerProfile(String(empId), {
    contactName: "Asha Director",
    phone: "9876543210",
    industry: "Hospitality",
    address: "101 Main Road, Shivaji Nagar",
    city: "Nashik",
    state: "Maharashtra",
    pincode: "422001",
    about: "Commercial kitchen and catering facility in Nashik.",
    governmentIdType: "pan",
    governmentIdNumber: "ABCDE1234F",
  });
  await m.VerificationDocument.create({
    ownerType: "employer",
    ownerId: empId,
    docType: "owner_id",
    title: "Owner PAN",
    filename: "pan.pdf",
    contentType: "application/pdf",
    sizeBytes: 12,
    data: Buffer.from("%PDF-1.4\n"),
  });
};
const adminReq = (id, body = {}) => ({
  params: { id: String(id) },
  body,
  ip: "127.0.0.1",
  admin: { _id: new mongoose.Types.ObjectId(), name: "Asha Admin", email: "asha@admin.test" },
});
const rejectsWith = (p, status) =>
  assert.rejects(p, (e: any) => {
    assert.equal(e.status, status, e.message);
    return true;
  });

test("setting on: new employer is pending and cannot post a job, with a clear message", async (t) => {
  if (!ready) return t.skip(skipReason);
  await setApproval(true);
  const emp = await register();
  assert.equal(emp.status, "pending");
  assert.equal((await m.Employer.findById(emp._id).lean()).status, "pending");

  await assert.rejects(m.createJob(String(emp._id), jobFields()), (e: any) => {
    assert.equal(e.status, 403);
    assert.match(e.message, /waiting for admin approval/i);
    assert.equal(e.extra.code, "EMPLOYER_NOT_APPROVED");
    return true;
  });
  assert.equal(await mongoose.model("Job").countDocuments({ employer: emp._id }), 0);
});

test("setting off: new employer is active and posts as before", async (t) => {
  if (!ready) return t.skip(skipReason);
  await setApproval(false);
  const emp = await register();
  assert.equal(emp.status, "active");
  await assert.doesNotReject(m.createJob(String(emp._id), jobFields()));
});

test("after approval the employer can post; approval verifies, notifies and is audited", async (t) => {
  if (!ready) return t.skip(skipReason);
  await setApproval(true);
  const emp = await register();
  await rejectsWith(m.createJob(String(emp._id), jobFields()), 403);

  await completeEmployerProfileForApproval(emp._id);
  const out = await m.approveEmployer(adminReq(emp._id));
  assert.deepEqual(out, { status: "active", verified: true });
  const saved = await m.Employer.findById(emp._id).lean();
  assert.equal(saved.status, "active");
  assert.equal(saved.verified, true);
  assert.ok(saved.approvedAt);

  await assert.doesNotReject(m.createJob(String(emp._id), jobFields()));

  const notes = await m.Notification.find({ recipient: emp._id, type: "employer_approved" }).lean();
  assert.equal(notes.length, 1);
  assert.equal(notes[0].role, "employer");

  const audit = await m.AuditLog.findOne({ action: "employer.approved", targetId: String(emp._id) }).lean();
  assert.ok(audit, "approve is in the audit log");
  assert.equal(audit.module, "employers");

  await rejectsWith(m.approveEmployer(adminReq(emp._id)), 409); // already approved
});

test("rejecting needs a reason; the reason is stored, shown to the employer and audited", async (t) => {
  if (!ready) return t.skip(skipReason);
  await setApproval(true);
  const emp = await register();

  await rejectsWith(m.rejectEmployer(adminReq(emp._id, {})), 400);
  await rejectsWith(m.rejectEmployer(adminReq(emp._id, { reason: "   " })), 400);
  await rejectsWith(m.rejectEmployer(adminReq(emp._id, { reason: "no" })), 400);
  assert.equal((await m.Employer.findById(emp._id).lean()).status, "pending", "still pending after failed attempts");
  assert.equal(await m.Notification.countDocuments({ recipient: emp._id }), 0);

  await m.rejectEmployer(adminReq(emp._id, { reason: "Company details could not be verified" }));
  const saved = await m.Employer.findById(emp._id).lean();
  assert.equal(saved.status, "rejected");
  assert.equal(saved.verified, false);
  assert.equal(saved.rejectionReason, "Company details could not be verified");

  const note = await m.Notification.findOne({ recipient: emp._id, type: "employer_rejected" }).lean();
  assert.ok(note);
  assert.match(note.message, /Company details could not be verified/);
  assert.doesNotMatch(note.message, /Asha/);

  await assert.rejects(m.createJob(String(emp._id), jobFields()), (e: any) => {
    assert.equal(e.status, 403);
    assert.match(e.message, /Company details could not be verified/);
    return true;
  });

  const audit = await m.AuditLog.findOne({ action: "employer.rejected", targetId: String(emp._id) }).lean();
  assert.equal(audit.details.reason, "Company details could not be verified");

  const dash = await m.getDashboard(String(emp._id));
  assert.equal(dash.account.status, "rejected");
  assert.equal(dash.account.rejectionReason, "Company details could not be verified");

  // A rejected employer can be approved once complete & reviewed.
  await completeEmployerProfileForApproval(emp._id);
  await m.approveEmployer(adminReq(emp._id));
  assert.equal((await m.Employer.findById(emp._id).lean()).rejectionReason, "");
  await assert.doesNotReject(m.createJob(String(emp._id), jobFields()));
});

test("employers with no status field (created before this feature) are treated as active", async (t) => {
  if (!ready) return t.skip(skipReason);
  const _id = new mongoose.Types.ObjectId();
  // Insert straight into the collection so no schema default adds a status.
  await m.Employer.collection.insertOne({ _id, companyName: "Legacy Co", email: `${uniq()}@legacy.test`, password: "x" });
  assert.equal((await m.Employer.collection.findOne({ _id })).status, undefined);

  await setApproval(true); // even with approval switched on, existing employers are unaffected
  await assert.doesNotReject(m.createJob(String(_id), jobFields()));
  const dash = await m.getDashboard(String(_id));
  assert.equal(dash.account.status, "active");

  const active = await m.listEmployers({ status: "active", limit: 100 });
  assert.ok(active.data.some((e) => e.id === String(_id)), "legacy employer shows under Active");
  const pending = await m.listEmployers({ status: "pending", limit: 100 });
  assert.ok(!pending.data.some((e) => e.id === String(_id)));
});

test("admin list filters pending and verified; suspend/reactivate cannot bypass approval", async (t) => {
  if (!ready) return t.skip(skipReason);
  await setApproval(true);
  const emp = await register();

  const pending = await m.listEmployers({ status: "pending", limit: 100 });
  assert.ok(pending.data.some((e) => e.id === String(emp._id)));
  const active = await m.listEmployers({ status: "active", limit: 100 });
  assert.ok(!active.data.some((e) => e.id === String(emp._id)));

  await rejectsWith(m.reactivateEmployer(adminReq(emp._id, {})), 409);
  await rejectsWith(m.suspendEmployer(adminReq(emp._id, { reason: "Some long reason", confirmation: true })), 409);
  assert.equal((await m.Employer.findById(emp._id).lean()).status, "pending");

  await completeEmployerProfileForApproval(emp._id);
  await m.approveEmployer(adminReq(emp._id));
  const verified = await m.listEmployers({ verified: "true", limit: 100 });
  assert.ok(verified.data.some((e) => e.id === String(emp._id) && e.verified === true));
});
