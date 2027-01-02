import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/hiremate-test";
process.env.JWT_SECRET ||= "test-only-secret-that-is-long-enough-for-unit-tests";
process.env.ADMIN_JWT_SECRET ||= "admin-test-only-secret-that-is-even-longer-for-tests";
process.env.RAZORPAY_KEY_ID ||= "rzp_test_key123";
process.env.RAZORPAY_KEY_SECRET ||= "rzp_test_secret_456";
process.env.RAZORPAY_WEBHOOK_SECRET ||= "rzp_webhook_secret_789";

let mongoose: any;
let memory: any;
let ready = false;
let m: any = {};

function signRz(orderId: string, paymentId: string) {
  return createHmac("sha256", process.env.RAZORPAY_KEY_SECRET!)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

function signWebhook(bodyStr: string) {
  return createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET!)
    .update(bodyStr)
    .digest("hex");
}

let orderSeq = 1;
let refundSeq = 1;

before(async () => {
  let uri = process.env.MONGO_TEST_URI;
  if (!uri) {
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    memory = await MongoMemoryServer.create();
    uri = memory.getUri();
  }
  ({ default: mongoose } = await import("mongoose"));
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });

  const [
    WorkerMod,
    EmployerMod,
    JobMod,
    ApplicationMod,
    AdminMod,
    AuditLogMod,
    WorkerCreditBalanceMod,
    CreditTransactionMod,
    PaymentMod,
    RefundMod,
    WorkerCreditPlanMod,
    EmployerSubscriptionPlanMod,
    EmployerSubscriptionMod,
    FeaturedJobPlanMod,
    FeaturedJobPurchaseMod,
    seedSvc,
    rzSvc,
    wkCreditSvc,
    empSubSvc,
    featSvc,
    paySvc,
    refundSvc,
    adminMonSvc,
    appSvc,
    jobSvc,
    empJobSvc,
  ] = await Promise.all([
    import("../src/models/Worker.js"),
    import("../src/models/Employer.js"),
    import("../src/models/Job.js"),
    import("../src/models/Application.js"),
    import("../src/models/Admin.js"),
    import("../src/models/AuditLog.js"),
    import("../src/models/WorkerCreditBalance.js"),
    import("../src/models/CreditTransaction.js"),
    import("../src/models/Payment.js"),
    import("../src/models/Refund.js"),
    import("../src/models/WorkerCreditPlan.js"),
    import("../src/models/EmployerSubscriptionPlan.js"),
    import("../src/models/EmployerSubscription.js"),
    import("../src/models/FeaturedJobPlan.js"),
    import("../src/models/FeaturedJobPurchase.js"),
    import("../src/services/monetizationSeedService.js"),
    import("../src/services/razorpayService.js"),
    import("../src/services/workerCreditService.js"),
    import("../src/services/employerSubscriptionService.js"),
    import("../src/services/featuredJobService.js"),
    import("../src/services/paymentService.js"),
    import("../src/services/refundService.js"),
    import("../src/services/adminMonetizationService.js"),
    import("../src/services/applicationService.js"),
    import("../src/services/jobService.js"),
    import("../src/services/employerJobService.js"),
  ]);

  m = {
    Worker: WorkerMod.default,
    Employer: EmployerMod.default,
    Job: JobMod.default,
    Application: ApplicationMod.default,
    Admin: AdminMod.default,
    AuditLog: AuditLogMod.default,
    WorkerCreditBalance: WorkerCreditBalanceMod.default,
    CreditTransaction: CreditTransactionMod.default,
    Payment: PaymentMod.default,
    Refund: RefundMod.default,
    WorkerCreditPlan: WorkerCreditPlanMod.default,
    EmployerSubscriptionPlan: EmployerSubscriptionPlanMod.default,
    EmployerSubscription: EmployerSubscriptionMod.default,
    FeaturedJobPlan: FeaturedJobPlanMod.default,
    FeaturedJobPurchase: FeaturedJobPurchaseMod.default,
    ...seedSvc,
    ...rzSvc,
    ...wkCreditSvc,
    ...empSubSvc,
    ...featSvc,
    ...paySvc,
    ...refundSvc,
    ...adminMonSvc,
    ...appSvc,
    ...jobSvc,
    ...empJobSvc,
  };

  m.setRazorpayClientForTests({
    async createOrder({ amountPaise, currency = "INR" }: any) {
      return {
        id: `order_test_${orderSeq++}`,
        amount: amountPaise,
        currency,
        status: "created",
      };
    },
    async createRefund({ amountPaise }: any) {
      return {
        id: `rfnd_test_${refundSeq++}`,
        amount: amountPaise,
        status: "processed",
      };
    },
  });

  await m.ensureDefaultMonetizationPlans({ force: true });
  ready = true;
});

after(async () => {
  m?.setRazorpayClientForTests?.(null);
  if (mongoose?.connection?.readyState) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
  await memory?.stop();
});

async function makeWorker(suffix: string) {
  return m.Worker.create({
    name: `Worker ${suffix}`,
    phone: `999000${suffix}`,
    email: `worker${suffix}@test.local`,
    verified: true,
    verificationStatus: "approved",
    status: "active",
  });
}

async function makeEmployer(suffix: string) {
  return m.Employer.create({
    companyName: `Company ${suffix}`,
    email: `emp${suffix}@test.local`,
    password: "hashed-password",
    verified: true,
    verificationStatus: "approved",
    status: "active",
  });
}

async function makeAdmin() {
  return m.Admin.create({
    name: "Super Admin",
    email: "admin@hiremate.local",
    passwordHash: "hash",
    accountType: "super_admin",
    status: "active",
  });
}

const jobInput = (title: string) => ({
  jobTitle: title,
  description: "Test job description",
  skills: "Plumbing",
  location: "Nashik",
  salary: 600,
  vacancies: 2,
});

// ── WORKER TESTS ─────────────────────────────────────────────────────────────

test("Worker free credits: 5 lifetime credits, no duplicates on re-sync, first 5 apps free, 6th blocked", async () => {
  assert.ok(ready);
  const worker = await makeWorker("1001");
  const emp = await makeEmployer("1001");

  // Upgrade employer to Business so they can post 6 jobs
  const bizPlan = await m.EmployerSubscriptionPlan.findOne({ slug: "business" });
  await m.ensureEmployerFreeSubscription(emp._id);
  const orderEmp = await m.createEmployerSubscriptionOrder({ employerId: emp._id, planId: String(bizPlan._id) });
  await m.verifyAndCompletePayment({
    actorId: emp._id,
    actorType: "employer",
    razorpayOrderId: orderEmp.razorpayOrderId,
    razorpayPaymentId: "pay_emp_biz_1",
    razorpaySignature: signRz(orderEmp.razorpayOrderId, "pay_emp_biz_1"),
  });

  // Grant free credits multiple times -> must stay 5
  await m.ensureWorkerFreeCredits(worker._id);
  await m.ensureWorkerFreeCredits(worker._id);
  let summary = await m.getWorkerCreditSummary(worker._id);
  assert.equal(summary.availableCredits, 5);
  assert.equal(summary.freeCreditsRemaining, 5);

  const jobs = [];
  for (let i = 1; i <= 6; i++) {
    jobs.push(await m.createJob(emp._id, jobInput(`Job ${i}`)));
  }

  // First 5 applications succeed using free credits
  for (let i = 0; i < 5; i++) {
    await m.applyToJob(worker._id, jobs[i]._id, { applicantName: worker.name });
  }

  summary = await m.getWorkerCreditSummary(worker._id);
  assert.equal(summary.freeCreditsRemaining, 0);
  assert.equal(summary.availableCredits, 0);
  assert.equal(summary.totalCreditsConsumed, 5);
  assert.equal(summary.lowCreditAlert, "empty_0");

  // Duplicate application does NOT consume credits or change balance
  await assert.rejects(
    () => m.applyToJob(worker._id, jobs[0]._id, { applicantName: worker.name }),
    /Already applied/,
  );

  // 6th application blocked without paid credits
  await assert.rejects(
    () => m.applyToJob(worker._id, jobs[5]._id, { applicantName: worker.name }),
    (err: any) => err.status === 402 && err.extra?.code === "INSUFFICIENT_CREDITS",
  );
});

test("Worker credit packs (Starter 10, Value 12, Pro 30), accumulation, expiration & concurrency", async () => {
  const worker = await makeWorker("1002");
  const emp = await makeEmployer("1002");
  const starter = await m.WorkerCreditPlan.findOne({ slug: "starter" });
  const value = await m.WorkerCreditPlan.findOne({ slug: "value" });
  const pro = await m.WorkerCreditPlan.findOne({ slug: "pro" });

  assert.equal(starter.price, 49);
  assert.equal(starter.credits, 10);
  assert.equal(value.price, 99);
  assert.equal(value.credits, 12);
  assert.equal(pro.price, 199);
  assert.equal(pro.credits, 30);

  for (const [idx, plan] of [starter, value, pro].entries()) {
    const order = await m.createWorkerCreditOrder({ workerId: worker._id, planId: String(plan._id) });
    const payId = `pay_wk_${idx}_${Date.now()}`;
    await m.verifyAndCompletePayment({
      actorId: worker._id,
      actorType: "worker",
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: payId,
      razorpaySignature: signRz(order.razorpayOrderId, payId),
    });
  }

  let summary = await m.getWorkerCreditSummary(worker._id);
  // 5 free + 10 + 12 + 30 = 57
  assert.equal(summary.freeCreditsRemaining, 5);
  assert.equal(summary.purchasedCreditsRemaining, 52);
  assert.equal(summary.availableCredits, 57);

  // Expire one purchased lot manually in the past and verify free credits never expire
  await m.WorkerCreditBalance.updateOne(
    { worker: worker._id, "creditLots.planName": "Starter" },
    { $set: { "creditLots.$.expiresAt": new Date(Date.now() - 1000) } },
  );
  summary = await m.getWorkerCreditSummary(worker._id);
  assert.equal(summary.freeCreditsRemaining, 5);
  assert.equal(summary.purchasedCreditsRemaining, 42);
  assert.equal(summary.totalCreditsExpired, 10);

  // Concurrent applications on a worker with 2 credits must never go negative
  const w2 = await makeWorker("1003");
  await m.ensureWorkerFreeCredits(w2._id);
  await m.WorkerCreditBalance.updateOne(
    { worker: w2._id },
    { $set: { freeCreditsRemaining: 2, "creditLots.0.remainingCredits": 2 } },
  );
  const bizPlan = await m.EmployerSubscriptionPlan.findOne({ slug: "business" });
  const o2 = await m.createEmployerSubscriptionOrder({ employerId: emp._id, planId: String(bizPlan._id) });
  await m.verifyAndCompletePayment({
    actorId: emp._id,
    actorType: "employer",
    razorpayOrderId: o2.razorpayOrderId,
    razorpayPaymentId: "pay_emp_conc",
    razorpaySignature: signRz(o2.razorpayOrderId, "pay_emp_conc"),
  });
  const cJobs = [];
  for (let i = 0; i < 4; i++) cJobs.push(await m.createJob(emp._id, jobInput(`Conc ${i}`)));

  const results = await Promise.allSettled(
    cJobs.map((j) => m.applyToJob(w2._id, j._id, { applicantName: w2.name })),
  );
  const fulfilled = results.filter((r) => r.status === "fulfilled").length;
  assert.equal(fulfilled, 2);
  const bal2 = await m.getWorkerCreditSummary(w2._id);
  assert.equal(bal2.availableCredits, 0);
});

// ── EMPLOYER & FEATURED TESTS ────────────────────────────────────────────────

test("Employer plans: Free (1 job, 10 apps), Starter (3), Business (10), Enterprise (30), safe expiry & featured jobs", async () => {
  const emp = await makeEmployer("2001");
  await m.ensureEmployerFreeSubscription(emp._id);

  let sub = await m.getEmployerSubscriptionSummary(emp._id);
  assert.equal(sub.subscription.planSlug, "free");
  assert.equal(sub.subscription.activeJobLimit, 1);
  assert.equal(sub.subscription.applicationLimitPerJob, 10);

  const j1 = await m.createJob(emp._id, jobInput("Emp Free Job 1"));
  await assert.rejects(
    () => m.createJob(emp._id, jobInput("Emp Free Job 2")),
    (err: any) => err.status === 403 && err.extra?.code === "JOB_LIMIT_REACHED",
  );

  // Upgrade to Starter (3 active jobs)
  const starterPlan = await m.EmployerSubscriptionPlan.findOne({ slug: "starter" });
  assert.equal(starterPlan.monthlyPrice, 199);
  assert.equal(starterPlan.activeJobLimit, 3);
  assert.equal(starterPlan.applicationLimitPerJob, 50);

  const order = await m.createEmployerSubscriptionOrder({
    employerId: emp._id,
    planId: String(starterPlan._id),
  });
  await m.verifyAndCompletePayment({
    actorId: emp._id,
    actorType: "employer",
    razorpayOrderId: order.razorpayOrderId,
    razorpayPaymentId: "pay_emp_starter_1",
    razorpaySignature: signRz(order.razorpayOrderId, "pay_emp_starter_1"),
  });

  const j2 = await m.createJob(emp._id, jobInput("Starter Job 2"));
  const j3 = await m.createJob(emp._id, jobInput("Starter Job 3"));
  await assert.rejects(
    () => m.createJob(emp._id, jobInput("Starter Job 4")),
    (err: any) => err.status === 403 && err.extra?.code === "JOB_LIMIT_REACHED",
  );

  // Simulate expiration -> safe downgrade to Free Plan, existing 3 jobs remain intact!
  await m.EmployerSubscription.updateOne(
    { employer: emp._id, status: "active" },
    { $set: { expiryDate: new Date(Date.now() - 5000) } },
  );
  sub = await m.getEmployerSubscriptionSummary(emp._id);
  assert.equal(sub.subscription.planSlug, "free");
  assert.equal(sub.subscription.activeJobCount, 3);
  assert.equal(await m.Job.countDocuments({ employer: emp._id }), 3);

  // Purchase Featured 7-day boost (₹99) for j1
  const feat7 = await m.FeaturedJobPlan.findOne({ slug: "featured_7d" });
  assert.equal(feat7.price, 99);
  const fOrder = await m.createFeaturedJobOrder({
    employerId: emp._id,
    jobId: String(j1._id),
    planId: String(feat7._id),
  });
  await m.verifyAndCompletePayment({
    actorId: emp._id,
    actorType: "employer",
    razorpayOrderId: fOrder.razorpayOrderId,
    razorpayPaymentId: "pay_feat_1",
    razorpaySignature: signRz(fOrder.razorpayOrderId, "pay_feat_1"),
  });

  const j1After = await m.Job.findById(j1._id);
  assert.equal(j1After.isFeatured, true);

  // Featured job appears first in listActiveJobs
  const activeList = await m.listActiveJobs({});
  assert.equal(String(activeList[0]._id), String(j1._id));

  // Auto-expire featured job
  await m.Job.updateOne({ _id: j1._id }, { $set: { featuredUntil: new Date(Date.now() - 1000) } });
  await m.FeaturedJobPurchase.updateOne({ job: j1._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  await m.expireFeaturedJobs();
  const j1Expired = await m.Job.findById(j1._id);
  assert.equal(j1Expired.isFeatured, false);

  // Clean up reference check
  assert.ok(j2._id && j3._id);
});

// ── ADMIN & PAYMENT SECURITY TESTS ───────────────────────────────────────────

test("Payment security (invalid signature, duplicate verify, webhook idempotency, replay, refund) & Admin audit", async () => {
  const worker = await makeWorker("3001");
  const admin = await makeAdmin();
  const valuePlan = await m.WorkerCreditPlan.findOne({ slug: "value" });

  // 1. Invalid signature rejected
  const order1 = await m.createWorkerCreditOrder({ workerId: worker._id, planId: String(valuePlan._id) });
  await assert.rejects(
    () =>
      m.verifyAndCompletePayment({
        actorId: worker._id,
        actorType: "worker",
        razorpayOrderId: order1.razorpayOrderId,
        razorpayPaymentId: "pay_bad_sig",
        razorpaySignature: "invalid_signature",
      }),
    /Invalid payment signature/,
  );

  // 2. Valid signature succeeds & duplicate verify is idempotent
  const order2 = await m.createWorkerCreditOrder({ workerId: worker._id, planId: String(valuePlan._id) });
  const payId2 = "pay_valid_2";
  const sig2 = signRz(order2.razorpayOrderId, payId2);
  const v1 = await m.verifyAndCompletePayment({
    actorId: worker._id,
    actorType: "worker",
    razorpayOrderId: order2.razorpayOrderId,
    razorpayPaymentId: payId2,
    razorpaySignature: sig2,
  });
  assert.equal(v1.alreadyProcessed, false);

  const v2 = await m.verifyAndCompletePayment({
    actorId: worker._id,
    actorType: "worker",
    razorpayOrderId: order2.razorpayOrderId,
    razorpayPaymentId: payId2,
    razorpaySignature: sig2,
  });
  assert.equal(v2.alreadyProcessed, true);

  // 3. Duplicate webhook is idempotent
  const whPayload = {
    event: "payment.captured",
    payload: { payment: { entity: { id: payId2, order_id: order2.razorpayOrderId } } },
  };
  const whBody = JSON.stringify(whPayload);
  const whRes = await m.processRazorpayWebhook({
    rawBody: whBody,
    signature: signWebhook(whBody),
    payload: whPayload,
  });
  assert.equal(whRes.duplicate, true);

  // 4. Payment replay attempt (same razorpayPaymentId on different order) blocked
  const order3 = await m.createWorkerCreditOrder({ workerId: worker._id, planId: String(valuePlan._id) });
  await assert.rejects(
    () =>
      m.verifyAndCompletePayment({
        actorId: worker._id,
        actorType: "worker",
        razorpayOrderId: order3.razorpayOrderId,
        razorpayPaymentId: payId2,
        razorpaySignature: signRz(order3.razorpayOrderId, payId2),
      }),
    (err: any) => err.status === 409,
  );

  // 5. Admin refund revokes credits & prevents duplicate refund
  const refund = await m.processAdminRefund({
    admin,
    paymentId: String(order2.paymentId),
    reason: "Customer requested refund",
  });
  assert.equal(refund.status, "processed");

  const balAfterRefund = await m.getWorkerCreditSummary(worker._id);
  assert.equal(balAfterRefund.purchasedCreditsRemaining, 0);

  await assert.rejects(
    () =>
      m.processAdminRefund({
        admin,
        paymentId: String(order2.paymentId),
        reason: "Duplicate refund attempt",
      }),
    /Cannot refund/,
  );

  // 6. Admin credit adjustment creates AuditLog
  await m.adminAdjustWorkerCredits({
    admin,
    workerId: String(worker._id),
    adjustmentType: "bonus",
    credits: 3,
    reason: "Goodwill bonus",
  });
  const auditCount = await m.AuditLog.countDocuments({
    module: "monetization",
    action: "worker_credits.bonus",
  });
  assert.equal(auditCount, 1);
});
