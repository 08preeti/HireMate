import test, { before, after } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/hiremate-test";
process.env.JWT_SECRET ||= "test-only-secret-that-is-long-enough-for-unit-tests";
process.env.ADMIN_JWT_SECRET ||= "test-admin-jwt-secret-with-more-than-32-chars";
process.env.ADMIN_BCRYPT_COST ||= "4";

let mongoose;
let memory;
let server;
let base;
let skip = false;
let M;

const VALID_JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08]),
  Buffer.from("Exif\0\0", "latin1"),
  Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x02, 0x03, 0x04, 0xff, 0xd9]),
]);

const VALID_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF", "latin1");
const dataUrl = (mime, buf) => `data:${mime};base64,${buf.toString("base64")}`;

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
    skip = (`no test database available: ${err.message.slice(0, 120)}` as any);
    return;
  }

  const [
    { default: app },
    { default: bcrypt },
    { default: Admin },
    { default: AdminSession },
    { default: Employer },
    { default: Worker },
    { default: Job },
    { default: Setting },
    { default: VerificationDocument },
    { default: Notification },
    { default: AuditLog },
    adminTokens,
    adminCrypto,
    envMod,
    workerAuthSvc,
  ] = await Promise.all([
    import("../src/app.js"),
    import("bcryptjs"),
    import("../src/models/Admin.js"),
    import("../src/models/AdminSession.js"),
    import("../src/models/Employer.js"),
    import("../src/models/Worker.js"),
    import("../src/models/Job.js"),
    import("../src/models/Setting.js"),
    import("../src/models/VerificationDocument.js"),
    import("../src/models/Notification.js"),
    import("../src/models/AuditLog.js"),
    import("../src/utils/adminToken.js"),
    import("../src/utils/adminCrypto.js"),
    import("../src/config/env.js"),
    import("../src/services/workerAuthService.js"),
  ]);

  M = {
    bcrypt,
    Admin,
    AdminSession,
    Employer,
    Worker,
    Job,
    Setting,
    VerificationDocument,
    Notification,
    AuditLog,
    ...adminTokens,
    ...adminCrypto,
    env: envMod.env,
    ...workerAuthSvc,
  };

  await Promise.all([Admin, AdminSession, Employer, Worker, Job, Setting, VerificationDocument, Notification, AuditLog].map((m) => m.init()));
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  if (mongoose?.connection?.readyState === 1) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
  await memory?.stop();
});

async function makeAdmin({ permissions = [], accountType = "super_admin", name = "Review Admin" } = {}) {
  const email = `admin-${Math.random().toString(36).slice(2)}@hiremate.test`;
  const passwordHash = await M.bcrypt.hash("Pass12345678!", 4);
  const admin = await M.Admin.create({
    name,
    email,
    passwordHash,
    accountType,
    permissions,
    status: "active",
  });
  const csrfToken = `csrf-${Math.random().toString(36).slice(2)}`;
  const future = new Date(Date.now() + 3600_000);
  const session = await M.AdminSession.create({
    admin: admin._id,
    refreshTokenHash: M.sha256(`rt-${csrfToken}`),
    csrfHash: M.sha256(csrfToken),
    tokenVersion: admin.tokenVersion ?? 1,
    mfaVerified: true,
    expiresAt: future,
    absoluteExpiresAt: future,
  });
  const accessToken = M.signAdminAccessToken({
    adminId: admin._id,
    sessionId: session._id,
    tokenVersion: admin.tokenVersion ?? 1,
  });
  return {
    admin,
    csrfToken,
    cookieHeader: `${M.env.admin.cookies.access}=${encodeURIComponent(accessToken)}`,
  };
}

async function call(method, path, { token, body, admin }: any = {}) {
  const headers: any = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (admin) {
    headers["X-Requested-With"] = "hiremate-admin";
    headers["X-CSRF-Token"] = admin.csrfToken;
    headers.Cookie = admin.cookieHeader;
  }
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})), headers: res.headers, res };
}

test("Complete Worker & Employer Verification Lifecycle", { skip }, async () => {
  await M.Setting.findOneAndUpdate(
    { key: "platform" },
    { $set: { "moderation.requireApprovalForNewEmployers": true } },
    { upsert: true },
  );

  const superAdmin = await makeAdmin({ accountType: "super_admin", name: "Priya Reviewer" });
  const modAdmin = await makeAdmin({ accountType: "staff_admin", permissions: ["reports.manage"], name: "Mod" });

  // 1. New Employer Registration -> Pending Review
  const empReg: any = await call("POST", "/api/employer/register", {
    body: {
      companyName: "Sunrise Foods",
      email: "sunrise@hiremate.test",
      password: "Password123!",
    },
  });
  assert.equal(empReg.status, 200);
  assert.equal(empReg.data.employer.status, "pending");
  assert.equal(empReg.data.employer.verificationStatus, "pending");
  const empToken = empReg.data.token;
  const empId = String(empReg.data.employer._id);

  // 2. New Worker Registration via OTP -> Pending Review
  const wPhone = "9820012345";
  const otpRes: any = await call("POST", "/api/workers/send-otp", { body: { phone: wPhone } });
  assert.equal(otpRes.status, 200);
  const wVerify: any = await call("POST", "/api/workers/verify-otp", {
    body: { phone: wPhone, otp: otpRes.data.otp, name: "Ramesh Kumar", skills: "Cook", location: "Nashik" },
  });
  assert.equal(wVerify.status, 200);
  assert.equal(wVerify.data.worker.verificationStatus, "pending");
  assert.equal(wVerify.data.worker.verified, false);
  const workerToken = wVerify.data.token;
  const workerId = String(wVerify.data.worker._id);

  // Also create an already-verified employer with an active job so we can test Worker apply blocking
  const approvedEmployer = await M.Employer.create({
    companyName: "Verified Co",
    email: "verified@hiremate.test",
    password: "hash",
    status: "active",
    verified: true,
    verificationStatus: "approved",
  });
  const activeJob = await M.Job.create({
    jobTitle: { en: "Cook" },
    skills: { en: "Cooking" },
    location: { en: "Nashik" },
    salary: 900,
    category: "Cook",
    employer: approvedEmployer._id,
    status: "active",
  });

  // 3. Access Control: Pending Employer & Pending Worker blocked by backend middleware across ALL work/hiring routes!
  const blockedPostJob: any = await call("POST", "/api/jobs", {
    token: empToken,
    body: { jobTitle: "Helper", location: "Nashik", salary: 600, skills: "Cleaning", paymentMethod: "Cash", isUrgent: false },
  });
  assert.equal(blockedPostJob.status, 403);
  assert.equal(blockedPostJob.data.code, "ACCOUNT_NOT_VERIFIED");
  assert.equal(blockedPostJob.data.submitted, false);
  assert.equal(blockedPostJob.data.hasDocuments, false);

  const blockedEmpWorkers: any = await call("GET", "/api/employer/workers", { token: empToken });
  assert.equal(blockedEmpWorkers.status, 403);
  assert.equal(blockedEmpWorkers.data.code, "ACCOUNT_NOT_VERIFIED");

  const blockedApply: any = await call("POST", `/api/applications/${activeJob._id}/apply`, {
    token: workerToken,
    body: { applicantName: "Ramesh Kumar" },
  });
  assert.equal(blockedApply.status, 403);
  assert.equal(blockedApply.data.code, "ACCOUNT_NOT_VERIFIED");
  assert.equal(blockedApply.data.submitted, false);
  assert.equal(blockedApply.data.hasDocuments, false);

  const blockedAccept: any = await call("POST", "/api/workers/accept-job", {
    token: workerToken,
    body: { jobId: String(activeJob._id) },
  });
  assert.equal(blockedAccept.status, 403);
  assert.equal(blockedAccept.data.code, "ACCOUNT_NOT_VERIFIED");

  const blockedOffer: any = await call("PUT", `/api/applications/offer/${activeJob._id}`, {
    token: workerToken,
    body: { response: "confirmed" },
  });
  assert.equal(blockedOffer.status, 403);
  assert.equal(blockedOffer.data.code, "ACCOUNT_NOT_VERIFIED");

  const blockedWorkStatus: any = await call("PUT", `/api/applications/status/${activeJob._id}`, {
    token: workerToken,
    body: { status: "on_the_way" },
  });
  assert.equal(blockedWorkStatus.status, 403);
  assert.equal(blockedWorkStatus.data.code, "ACCOUNT_NOT_VERIFIED");

  const blockedJobsList: any = await call("GET", "/api/jobs", { token: workerToken });
  assert.equal(blockedJobsList.status, 403);
  assert.equal(blockedJobsList.data.code, "ACCOUNT_NOT_VERIFIED");

  const blockedJobDetail: any = await call("GET", `/api/jobs/${activeJob._id}`, { token: workerToken });
  assert.equal(blockedJobDetail.status, 403);
  assert.equal(blockedJobDetail.data.code, "ACCOUNT_NOT_VERIFIED");

  const blockedJobAlerts: any = await call("GET", "/api/workers/job-alerts?lat=20&lng=73", { token: workerToken });
  assert.equal(blockedJobAlerts.status, 403);
  assert.equal(blockedJobAlerts.data.code, "ACCOUNT_NOT_VERIFIED");

  // Unauthorized moderator (lacks users.manage) cannot approve or reject
  const modApprove = await call("POST", `/api/admin/portal/workers/${workerId}/approve`, { admin: modAdmin, body: {} });
  assert.equal(modApprove.status, 403);

  // Even Super Admin CANNOT approve incomplete Worker or Employer before details & gov ID doc are submitted
  const prematureApproveW = await call("POST", `/api/admin/portal/workers/${workerId}/approve`, { admin: superAdmin, body: {} });
  assert.equal(prematureApproveW.status, 400);
  const prematureApproveE = await call("POST", `/api/admin/portal/employers/${empId}/approve`, { admin: superAdmin, body: {} });
  assert.equal(prematureApproveE.status, 400);

  // 4. Incomplete submission blocked until required profile details + address + gov ID + documents are provided
  const workerIncompleteSubmit: any = await call("POST", "/api/workers/verification/submit", { token: workerToken });
  assert.equal(workerIncompleteSubmit.status, 400);
  assert.match(workerIncompleteSubmit.data.message, /address|document|government/i);

  const empIncompleteSubmit: any = await call("POST", "/api/employer/verification/submit", { token: empToken });
  assert.equal(empIncompleteSubmit.status, 400);
  assert.match(empIncompleteSubmit.data.message, /Contact person|address|document|government/i);

  // Reject invalid document format
  const badDoc = await call("POST", "/api/workers/verification/documents", {
    token: workerToken,
    body: { docType: "aadhaar", title: "Aadhaar Card", fileDataUrl: "data:image/svg+xml;base64,PHN2Zy8+" },
  });
  assert.equal(badDoc.status, 400);

  // 5. Complete mandatory profile, residential/business address, valid gov ID proof & upload docs
  const wProfileSave: any = await call("PUT", `/api/workers/update/${workerId}`, {
    token: workerToken,
    body: {
      name: "Ramesh Kumar",
      gender: "male",
      location: "Panchavati, Nashik",
      address: "Flat 4, Sai Plaza, Panchavati",
      city: "Nashik",
      state: "Maharashtra",
      pincode: "422003",
      skills: "Cook",
      experienceYears: 5,
      about: "Home and catering cook with 5 years experience.",
      governmentIdType: "aadhaar",
      governmentIdNumber: "234567890123",
    },
  });
  assert.equal(wProfileSave.status, 200);
  assert.equal(wProfileSave.data.governmentIdMasked, "XXXX-XXXX-0123");
  assert.equal("governmentIdNumber" in (wProfileSave.data as any), false);

  const wDocUpload: any = await call("POST", "/api/workers/verification/documents", {
    token: workerToken,
    body: { docType: "aadhaar", title: "Aadhaar Card", fileDataUrl: dataUrl("image/jpeg", VALID_JPEG), filename: "aadhaar.jpg" },
  });
  assert.equal(wDocUpload.status, 201);
  const wDocId = wDocUpload.data.id;

  // Cross-account document protection: employer cannot view worker's doc
  const empStealDoc = await fetch(`${base}${wDocUpload.data.url}`, { headers: { Authorization: `Bearer ${empToken}` } });
  assert.equal(empStealDoc.status, 403);

  const empProfileSave: any = await call("PUT", "/api/employer/profile", {
    token: empToken,
    body: {
      contactName: "Suresh Shinde",
      phone: "9811122233",
      industry: "Hospitality",
      address: "18 College Road, Opposite Central Mall",
      city: "Nashik",
      state: "Maharashtra",
      pincode: "422005",
      website: "n/a",
      about: "Family restaurant and catering group serving Nashik since 2018.",
      governmentIdType: "pan",
      governmentIdNumber: "ABCDE1234F",
    },
  });
  assert.equal(empProfileSave.status, 200);
  assert.equal(empProfileSave.data.website, "");
  assert.equal(empProfileSave.data.governmentIdMasked, "XXXXXX234F");
  assert.equal("governmentIdNumber" in (empProfileSave.data as any), false);

  const empWebsiteDomainSave: any = await call("PUT", "/api/employer/profile", {
    token: empToken,
    body: { website: "sunrisefoods.in" },
  });
  assert.equal(empWebsiteDomainSave.status, 200);
  assert.equal(empWebsiteDomainSave.data.website, "https://sunrisefoods.in");

  const eDocUpload = await call("POST", "/api/employer/verification/documents", {
    token: empToken,
    body: { docType: "owner_id", title: "Owner PAN Card", fileDataUrl: dataUrl("application/pdf", VALID_PDF), filename: "owner-pan.pdf" },
  });
  assert.equal(eDocUpload.status, 201);

  // Submit both for verification -> sends user & admin notifications
  const wSubmit: any = await call("POST", "/api/workers/verification/submit", { token: workerToken });
  assert.equal(wSubmit.status, 200);
  assert.equal(wSubmit.data.status, "pending");
  assert.equal(wSubmit.data.submitted, true);
  assert.equal(wSubmit.data.hasDocuments, true);

  const eSubmit: any = await call("POST", "/api/employer/verification/submit", { token: empToken });
  assert.equal(eSubmit.status, 200);
  assert.equal(eSubmit.data.status, "pending");
  assert.equal(eSubmit.data.submitted, true);

  // After submission, blocked API routes report submitted=true so popup shows "under verification" message
  const underReviewApply: any = await call("POST", `/api/applications/${activeJob._id}/apply`, {
    token: workerToken,
    body: { applicantName: "Ramesh Kumar" },
  });
  assert.equal(underReviewApply.status, 403);
  assert.equal(underReviewApply.data.submitted, true);
  assert.equal(underReviewApply.data.hasDocuments, true);

  assert.ok(await M.Notification.exists({ recipient: workerId, type: "verification_submitted" }));
  assert.ok(await M.Notification.exists({ recipient: empId, type: "verification_submitted" }));
  assert.ok(await M.Notification.exists({ recipient: superAdmin.admin._id, role: "admin", type: "verification_submitted" }));

  // Admin can inspect complete detail + stream document
  const adminWorkerDetail: any = await call("GET", `/api/admin/portal/workers/${workerId}`, { admin: superAdmin });
  assert.equal(adminWorkerDetail.status, 200);
  assert.equal(adminWorkerDetail.data.data.verification.documents.length, 1);
  assert.equal(adminWorkerDetail.data.data.verification.completeness.readyForVerification, true);

  const adminDocRes = await fetch(`${base}/api/admin/portal/workers/${workerId}/documents/${wDocId}`, {
    headers: { Cookie: superAdmin.cookieHeader },
  });
  assert.equal(adminDocRes.status, 200);
  assert.equal(adminDocRes.headers.get("content-type"), "image/jpeg");

  // 6. Admin requests more info from Worker -> notifies Worker & flags doc for re-upload -> stays blocked
  const reqInfo: any = await call("POST", `/api/admin/portal/workers/${workerId}/request-info`, {
    admin: superAdmin,
    body: {
      message: "Please re-upload a clearer Aadhaar photo showing address.",
      missingFields: ["Address Proof"],
      reuploadDocIds: [wDocId],
    },
  });
  assert.equal(reqInfo.status, 200);
  assert.equal(reqInfo.data.data.verificationStatus, "more_info_requested");
  assert.ok(await M.Notification.exists({ recipient: workerId, type: "verification_more_info" }));

  // Still blocked while more_info_requested
  assert.equal(
    (await call("POST", `/api/applications/${activeJob._id}/apply`, { token: workerToken, body: { applicantName: "Ramesh Kumar" } })).status,
    403,
  );

  // Worker resubmits -> notifications sent
  const wResubmit1 = await call("POST", "/api/workers/verification/submit", { token: workerToken });
  assert.equal(wResubmit1.status, 200);
  assert.ok(await M.Notification.exists({ recipient: workerId, type: "verification_resubmitted" }));
  assert.ok(await M.Notification.exists({ recipient: superAdmin.admin._id, role: "admin", type: "verification_resubmitted" }));

  // 7. Admin rejects Employer -> mandatory reason enforced -> rejected notification -> cannot leak admin name
  const emptyReject = await call("POST", `/api/admin/portal/employers/${empId}/reject`, { admin: superAdmin, body: { reason: "no" } });
  assert.equal(emptyReject.status, 400);

  const empReject = await call("POST", `/api/admin/portal/employers/${empId}/reject`, {
    admin: superAdmin,
    body: { reason: "Uploaded registration document is expired" },
  });
  assert.equal(empReject.status, 200);
  const rejNote = await M.Notification.findOne({ recipient: empId, type: "employer_rejected" }).lean();
  assert.ok(rejNote);
  assert.match(rejNote.message, /expired/);
  assert.doesNotMatch(rejNote.message, /Priya/);

  // Rejected Employer cannot post jobs
  const rejectedPost = await call("POST", "/api/jobs", {
    token: empToken,
    body: { jobTitle: "Cook", location: "Nashik", salary: 900, skills: "Cooking", paymentMethod: "Cash", isUrgent: false },
  });
  assert.equal(rejectedPost.status, 403);

  // 8. Rejected Employer fixes details & resubmits -> back to pending -> Admin approves both Worker & Employer!
  const empResubmit: any = await call("POST", "/api/employer/verification/submit", { token: empToken });
  assert.equal(empResubmit.status, 200);
  assert.equal(empResubmit.data.status, "pending");

  const wApprove: any = await call("POST", `/api/admin/portal/workers/${workerId}/approve`, { admin: superAdmin, body: { reason: "Verified ID" } });
  assert.equal(wApprove.status, 200);
  assert.equal(wApprove.data.data.verified, true);
  assert.ok(await M.Notification.exists({ recipient: workerId, type: "verification_approved" }));
  assert.ok(await M.AuditLog.exists({ action: "worker.approved", targetId: workerId }));

  const eApprove: any = await call("POST", `/api/admin/portal/employers/${empId}/approve`, { admin: superAdmin, body: { reason: "Verified license" } });
  assert.equal(eApprove.status, 200);
  assert.equal(eApprove.data.data.verified, true);
  assert.ok(await M.Notification.exists({ recipient: empId, type: "employer_approved" }));
  assert.ok(await M.AuditLog.exists({ action: "employer.approved", targetId: empId }));

  // 9. Verified Worker & Verified Employer now have full role access (browse/view jobs, post job, browse workers, apply, offer, work lifecycle)!
  const empWorkersNow = await call("GET", "/api/employer/workers", { token: empToken });
  assert.equal(empWorkersNow.status, 200);

  const workerJobsNow = await call("GET", "/api/jobs", { token: workerToken });
  assert.equal(workerJobsNow.status, 200);
  const workerAlertsNow = await call("GET", "/api/workers/job-alerts?lat=20&lng=73", { token: workerToken });
  assert.equal(workerAlertsNow.status, 200);

  const empPostNow: any = await call("POST", "/api/jobs", {
    token: empToken,
    body: { jobTitle: "Head Cook", location: "Nashik", salary: 1200, skills: "Cooking", paymentMethod: "Cash", isUrgent: false, category: "Cook" },
  });
  assert.equal(empPostNow.status, 201);

  const workerJobDetailNow = await call("GET", `/api/jobs/${empPostNow.data._id}`, { token: workerToken });
  assert.equal(workerJobDetailNow.status, 200);

  const workerApplyNow: any = await call("POST", `/api/applications/${empPostNow.data._id}/apply`, {
    token: workerToken,
    body: { applicantName: "Ramesh Kumar" },
  });
  assert.equal(workerApplyNow.status, 200);
  const appId = workerApplyNow.data.application._id;

  const empAcceptOffer = await call("PUT", `/api/applications/decision/${appId}`, {
    token: empToken,
    body: { decision: "accepted" },
  });
  assert.equal(empAcceptOffer.status, 200);

  const workerConfirmOffer = await call("PUT", `/api/applications/offer/${appId}`, {
    token: workerToken,
    body: { response: "confirmed" },
  });
  assert.equal(workerConfirmOffer.status, 200);

  const workerOnWay = await call("PUT", `/api/applications/status/${appId}`, {
    token: workerToken,
    body: { status: "on_the_way" },
  });
  assert.equal(workerOnWay.status, 200);

  // User-facing verification history never exposes admin personal names
  const wVerView: any = await call("GET", "/api/workers/verification", { token: workerToken });
  assert.equal(wVerView.status, 200);
  assert.ok(wVerView.data.history.length >= 4);
  for (const h of wVerView.data.history) {
    assert.equal("actorName" in h, false);
  }

  // 10. Admin can request re-verification on already-verified Worker & Employer -> revokes access until resubmitted & re-approved!
  const wReverify: any = await call("POST", `/api/admin/portal/workers/${workerId}/request-reverification`, {
    admin: superAdmin,
    body: { message: "Annual ID re-verification required.", missingFields: ["Government-issued ID proof document upload"] },
  });
  assert.equal(wReverify.status, 200);
  assert.equal(wReverify.data.data.verified, false);
  assert.equal(wReverify.data.data.reverificationRequested, true);
  assert.equal(wReverify.data.data.verificationStatus, "more_info_requested");
  assert.ok(await M.AuditLog.exists({ action: "worker.reverification_requested", targetId: workerId }));

  const eReverify: any = await call("POST", `/api/admin/portal/employers/${empId}/request-reverification`, {
    admin: superAdmin,
    body: { message: "Please re-upload updated business license.", reuploadDocIds: [] },
  });
  assert.equal(eReverify.status, 200);
  assert.equal(eReverify.data.data.verified, false);
  assert.equal(eReverify.data.data.reverificationRequested, true);
  assert.equal(eReverify.data.data.verificationStatus, "more_info_requested");
  assert.ok(await M.AuditLog.exists({ action: "employer.reverification_requested", targetId: empId }));

  // Both immediately lose restricted access again
  assert.equal((await call("GET", "/api/jobs", { token: workerToken })).status, 403);
  assert.equal((await call("GET", "/api/employer/workers", { token: empToken })).status, 403);
  assert.equal(
    (await call("POST", "/api/jobs", {
      token: empToken,
      body: { jobTitle: "Helper", location: "Nashik", salary: 700, skills: "Helper", paymentMethod: "Cash", isUrgent: false },
    })).status,
    403,
  );

  // Both resubmit -> Admin re-approves -> full access restored
  assert.equal((await call("POST", "/api/workers/verification/submit", { token: workerToken })).status, 200);
  assert.equal((await call("POST", "/api/employer/verification/submit", { token: empToken })).status, 200);
  assert.equal((await call("POST", `/api/admin/portal/workers/${workerId}/approve`, { admin: superAdmin, body: { reason: "Re-verified" } })).status, 200);
  assert.equal((await call("POST", `/api/admin/portal/employers/${empId}/approve`, { admin: superAdmin, body: { reason: "Re-verified" } })).status, 200);
  assert.equal((await call("GET", "/api/jobs", { token: workerToken })).status, 200);
  assert.equal((await call("GET", "/api/employer/workers", { token: empToken })).status, 200);
});
