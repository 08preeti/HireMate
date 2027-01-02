import mongoose from "mongoose";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import WorkerCreditPlan from "../models/WorkerCreditPlan.js";
import WorkerCreditBalance from "../models/WorkerCreditBalance.js";
import CreditTransaction from "../models/CreditTransaction.js";
import EmployerSubscriptionPlan from "../models/EmployerSubscriptionPlan.js";
import EmployerSubscription from "../models/EmployerSubscription.js";
import FeaturedJobPlan from "../models/FeaturedJobPlan.js";
import FeaturedJobPurchase from "../models/FeaturedJobPurchase.js";
import Payment from "../models/Payment.js";
import Refund from "../models/Refund.js";
import AuditLog from "../models/AuditLog.js";
import { ensureDefaultMonetizationPlans } from "./monetizationSeedService.js";
import { getWorkerCreditSummary } from "./workerCreditService.js";
import { getEmployerSubscriptionSummary } from "./employerSubscriptionService.js";
import { recordAudit } from "./adminAuditService.js";
import { HttpError } from "../utils/httpError.js";

function sanitizeSlug(raw: string, fallbackPrefix: string) {
  const cleaned = String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

export async function getMonetizationOverview() {
  await ensureDefaultMonetizationPlans();

  const [
    totalWorkers,
    totalEmployers,
    workersWithPurchasedCredits,
    activePaidEmployerSubs,
    activeWorkerPlans,
    activeEmployerPlans,
    creditAgg,
    totalEmployerSubscriptions,
    totalFeaturedPurchases,
    revenueByPurpose,
    recentTransactions,
  ] = await Promise.all([
    Worker.countDocuments({}),
    Employer.countDocuments({}),
    Payment.distinct("worker", {
      purpose: "worker_credit_pack",
      status: { $in: ["paid", "partially_refunded"] },
      worker: { $ne: null },
    }).then((ids) => ids.length),
    EmployerSubscription.countDocuments({
      status: "active",
      "planSnapshot.isDefaultFree": { $ne: true },
    }),
    WorkerCreditPlan.countDocuments({ isArchived: false, isActive: true }),
    EmployerSubscriptionPlan.countDocuments({ isArchived: false, isActive: true }),
    WorkerCreditBalance.aggregate([
      {
        $group: {
          _id: null,
          totalConsumed: { $sum: "$totalCreditsConsumed" },
          totalExpired: { $sum: "$totalCreditsExpired" },
        },
      },
    ]),
    EmployerSubscription.countDocuments({
      "planSnapshot.isDefaultFree": { $ne: true },
    }),
    FeaturedJobPurchase.countDocuments({}),
    Payment.aggregate([
      {
        $match: {
          status: { $in: ["paid", "partially_refunded", "refunded"] },
        },
      },
      {
        $group: {
          _id: "$purpose",
          grossAmount: { $sum: "$amount" },
          refundedAmount: { $sum: "$refundedAmount" },
          count: { $sum: 1 },
        },
      },
    ]),
    Payment.find({})
      .populate("worker", "name phone email")
      .populate("employer", "companyName email")
      .sort({ createdAt: -1, _id: -1 })
      .limit(15)
      .lean(),
  ]);

  const creditsPurchasedAgg = await Payment.aggregate([
    {
      $match: {
        purpose: "worker_credit_pack",
        status: { $in: ["paid", "partially_refunded"] },
      },
    },
    { $group: { _id: null, total: { $sum: "$creditsQuantity" } } },
  ]);

  const revMap: Record<string, { gross: number; refunded: number; net: number; count: number }> = {
    worker_credit_pack: { gross: 0, refunded: 0, net: 0, count: 0 },
    employer_subscription: { gross: 0, refunded: 0, net: 0, count: 0 },
    featured_job: { gross: 0, refunded: 0, net: 0, count: 0 },
  };
  for (const row of revenueByPurpose) {
    if (revMap[row._id]) {
      revMap[row._id] = {
        gross: row.grossAmount || 0,
        refunded: row.refundedAmount || 0,
        net: Math.max(0, (row.grossAmount || 0) - (row.refundedAmount || 0)),
        count: row.count || 0,
      };
    }
  }

  const totalSuccessfulRevenue =
    revMap.worker_credit_pack.net +
    revMap.employer_subscription.net +
    revMap.featured_job.net;

  return {
    totalRegisteredWorkers: totalWorkers,
    totalRegisteredEmployers: totalEmployers,
    workersWithPurchasedCredits,
    employersWithActivePaidSubscriptions: activePaidEmployerSubs,
    totalActiveWorkerPlans: activeWorkerPlans,
    totalActiveEmployerPlans: activeEmployerPlans,
    totalCreditsPurchased: creditsPurchasedAgg[0]?.total || 0,
    totalCreditsConsumed: creditAgg[0]?.totalConsumed || 0,
    totalExpiredCredits: creditAgg[0]?.totalExpired || 0,
    totalEmployerSubscriptions,
    totalFeaturedJobPurchases: totalFeaturedPurchases,
    totalSuccessfulPaymentRevenue: totalSuccessfulRevenue,
    revenueBreakdown: {
      workerRevenue: revMap.worker_credit_pack,
      employerSubscriptionRevenue: revMap.employer_subscription,
      featuredJobRevenue: revMap.featured_job,
    },
    recentTransactions,
  };
}

// ── Worker Plans CRUD ────────────────────────────────────────────────────────

export async function adminListWorkerPlans(includeArchived = true) {
  await ensureDefaultMonetizationPlans();
  const filter = includeArchived ? {} : { isArchived: false };
  return WorkerCreditPlan.find(filter)
    .sort({ isArchived: 1, displayOrder: 1, price: 1 })
    .lean();
}

export async function adminCreateWorkerPlan(req: any, admin: any, body: any) {
  const name = String(body.name || "").trim();
  const price = Number(body.price);
  const credits = Math.floor(Number(body.credits));
  const validityDays =
    body.validityDays === null || body.validityDays === "" || Number(body.validityDays) === 0
      ? null
      : Math.floor(Number(body.validityDays));

  if (!name) throw new HttpError(400, "Plan name is required");
  if (!Number.isFinite(price) || price < 0) throw new HttpError(400, "Invalid price");
  if (!Number.isFinite(credits) || credits < 1) throw new HttpError(400, "Credits must be >= 1");

  const slug = sanitizeSlug(body.slug || name, "wp");
  const plan = await WorkerCreditPlan.create({
    slug,
    name,
    description: String(body.description || "").trim(),
    price,
    credits,
    validityDays,
    isDefaultFree: false,
    isActive: body.isActive !== false,
    isArchived: false,
    displayOrder: Number.isFinite(Number(body.displayOrder)) ? Number(body.displayOrder) : 10,
    isPopular: Boolean(body.isPopular),
  });

  await recordAudit({
    req,
    adminId: admin._id,
    actorName: admin.name,
    actorEmail: admin.email,
    action: "worker_plan.created",
    module: "monetization",
    targetType: "WorkerCreditPlan",
    targetId: String(plan._id),
    targetLabel: plan.name,
    after: plan.toObject(),
  });
  return plan;
}

export async function adminUpdateWorkerPlan(req: any, admin: any, planId: string, body: any) {
  if (!mongoose.isValidObjectId(planId)) throw new HttpError(400, "Invalid plan ID");
  const plan = await WorkerCreditPlan.findById(planId);
  if (!plan) throw new HttpError(404, "Worker plan not found");

  const before = plan.toObject();
  if (body.name !== undefined) plan.name = String(body.name).trim();
  if (body.description !== undefined) plan.description = String(body.description).trim();
  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) throw new HttpError(400, "Invalid price");
    if (plan.isDefaultFree && price !== 0) {
      throw new HttpError(400, "Default Free plan price must remain 0");
    }
    plan.price = price;
  }
  if (body.credits !== undefined) {
    const credits = Math.floor(Number(body.credits));
    if (!Number.isFinite(credits) || credits < 1) throw new HttpError(400, "Invalid credits");
    plan.credits = credits;
  }
  if (body.validityDays !== undefined) {
    plan.validityDays =
      body.validityDays === null || body.validityDays === "" || Number(body.validityDays) === 0
        ? null
        : Math.floor(Number(body.validityDays));
  }
  if (body.isActive !== undefined) {
    if (plan.isDefaultFree && body.isActive === false) {
      throw new HttpError(400, "Default Free plan cannot be deactivated");
    }
    plan.isActive = Boolean(body.isActive);
  }
  if (body.isArchived !== undefined) {
    if (plan.isDefaultFree && body.isArchived === true) {
      throw new HttpError(400, "Default Free plan cannot be archived");
    }
    plan.isArchived = Boolean(body.isArchived);
    if (plan.isArchived) plan.isActive = false;
  }
  if (body.displayOrder !== undefined) plan.displayOrder = Number(body.displayOrder) || 0;
  if (body.isPopular !== undefined) plan.isPopular = Boolean(body.isPopular);

  await plan.save();

  await recordAudit({
    req,
    adminId: admin._id,
    actorName: admin.name,
    actorEmail: admin.email,
    action: "worker_plan.updated",
    module: "monetization",
    targetType: "WorkerCreditPlan",
    targetId: String(plan._id),
    targetLabel: plan.name,
    before,
    after: plan.toObject(),
  });
  return plan;
}

// ── Employer Plans CRUD ──────────────────────────────────────────────────────

export async function adminListEmployerPlans(includeArchived = true) {
  await ensureDefaultMonetizationPlans();
  const filter = includeArchived ? {} : { isArchived: false };
  return EmployerSubscriptionPlan.find(filter)
    .sort({ isArchived: 1, displayOrder: 1, monthlyPrice: 1 })
    .lean();
}

export async function adminCreateEmployerPlan(req: any, admin: any, body: any) {
  const name = String(body.name || "").trim();
  const monthlyPrice = Number(body.monthlyPrice);
  const activeJobLimit = Math.floor(Number(body.activeJobLimit));
  const applicationLimitPerJob =
    body.applicationLimitPerJob === null ||
    body.applicationLimitPerJob === "" ||
    body.applicationLimitPerJob === undefined
      ? null
      : Math.floor(Number(body.applicationLimitPerJob));

  if (!name) throw new HttpError(400, "Plan name is required");
  if (!Number.isFinite(monthlyPrice) || monthlyPrice < 0) {
    throw new HttpError(400, "Invalid monthly price");
  }
  if (!Number.isFinite(activeJobLimit) || activeJobLimit < 1) {
    throw new HttpError(400, "Active job limit must be >= 1");
  }
  if (
    applicationLimitPerJob !== null &&
    (!Number.isFinite(applicationLimitPerJob) || applicationLimitPerJob < 1)
  ) {
    throw new HttpError(400, "Application limit per job must be >= 1 or empty for unlimited");
  }

  const slug = sanitizeSlug(body.slug || name, "ep");
  const plan = await EmployerSubscriptionPlan.create({
    slug,
    name,
    description: String(body.description || "").trim(),
    monthlyPrice,
    activeJobLimit,
    applicationLimitPerJob,
    features: Array.isArray(body.features)
      ? body.features.map((f: any) => String(f).trim()).filter(Boolean)
      : [],
    durationDays:
      body.durationDays === null || body.durationDays === 0
        ? null
        : Math.floor(Number(body.durationDays || 30)),
    isDefaultFree: false,
    isActive: body.isActive !== false,
    isArchived: false,
    displayOrder: Number.isFinite(Number(body.displayOrder)) ? Number(body.displayOrder) : 10,
    isPopular: Boolean(body.isPopular),
  });

  await recordAudit({
    req,
    adminId: admin._id,
    actorName: admin.name,
    actorEmail: admin.email,
    action: "employer_plan.created",
    module: "monetization",
    targetType: "EmployerSubscriptionPlan",
    targetId: String(plan._id),
    targetLabel: plan.name,
    after: plan.toObject(),
  });
  return plan;
}

export async function adminUpdateEmployerPlan(req: any, admin: any, planId: string, body: any) {
  if (!mongoose.isValidObjectId(planId)) throw new HttpError(400, "Invalid plan ID");
  const plan = await EmployerSubscriptionPlan.findById(planId);
  if (!plan) throw new HttpError(404, "Employer plan not found");

  const before = plan.toObject();
  if (body.name !== undefined) plan.name = String(body.name).trim();
  if (body.description !== undefined) plan.description = String(body.description).trim();
  if (body.monthlyPrice !== undefined) {
    const p = Number(body.monthlyPrice);
    if (!Number.isFinite(p) || p < 0) throw new HttpError(400, "Invalid monthly price");
    if (plan.isDefaultFree && p !== 0) {
      throw new HttpError(400, "Default Free plan monthly price must remain 0");
    }
    plan.monthlyPrice = p;
  }
  if (body.activeJobLimit !== undefined) {
    const l = Math.floor(Number(body.activeJobLimit));
    if (!Number.isFinite(l) || l < 1) throw new HttpError(400, "Invalid active job limit");
    plan.activeJobLimit = l;
  }
  if (body.applicationLimitPerJob !== undefined) {
    plan.applicationLimitPerJob =
      body.applicationLimitPerJob === null || body.applicationLimitPerJob === ""
        ? null
        : Math.floor(Number(body.applicationLimitPerJob));
  }
  if (Array.isArray(body.features)) {
    plan.features = body.features.map((f: any) => String(f).trim()).filter(Boolean);
  }
  if (body.durationDays !== undefined) {
    plan.durationDays =
      body.durationDays === null || body.durationDays === "" || Number(body.durationDays) === 0
        ? null
        : Math.floor(Number(body.durationDays));
  }
  if (body.isActive !== undefined) {
    if (plan.isDefaultFree && body.isActive === false) {
      throw new HttpError(400, "Default Free plan must remain active");
    }
    plan.isActive = Boolean(body.isActive);
  }
  if (body.isArchived !== undefined) {
    if (plan.isDefaultFree && body.isArchived === true) {
      throw new HttpError(400, "Default Free plan cannot be archived");
    }
    plan.isArchived = Boolean(body.isArchived);
    if (plan.isArchived) plan.isActive = false;
  }
  if (body.displayOrder !== undefined) plan.displayOrder = Number(body.displayOrder) || 0;
  if (body.isPopular !== undefined) plan.isPopular = Boolean(body.isPopular);

  await plan.save();

  await recordAudit({
    req,
    adminId: admin._id,
    actorName: admin.name,
    actorEmail: admin.email,
    action: "employer_plan.updated",
    module: "monetization",
    targetType: "EmployerSubscriptionPlan",
    targetId: String(plan._id),
    targetLabel: plan.name,
    before,
    after: plan.toObject(),
  });
  return plan;
}

// ── Featured Job Plans CRUD ──────────────────────────────────────────────────

export async function adminListFeaturedPlans(includeArchived = true) {
  await ensureDefaultMonetizationPlans();
  const filter = includeArchived ? {} : { isArchived: false };
  return FeaturedJobPlan.find(filter)
    .sort({ isArchived: 1, displayOrder: 1, price: 1 })
    .lean();
}

export async function adminCreateFeaturedPlan(req: any, admin: any, body: any) {
  const name = String(body.name || "").trim();
  const price = Number(body.price);
  const durationDays = Math.floor(Number(body.durationDays));
  if (!name) throw new HttpError(400, "Package name is required");
  if (!Number.isFinite(price) || price < 0) throw new HttpError(400, "Invalid price");
  if (!Number.isFinite(durationDays) || durationDays < 1) {
    throw new HttpError(400, "Duration days must be >= 1");
  }

  const slug = sanitizeSlug(body.slug || `${name}_${durationDays}d`, "feat");
  const plan = await FeaturedJobPlan.create({
    slug,
    name,
    description: String(body.description || "").trim(),
    durationDays,
    price,
    isActive: body.isActive !== false,
    isArchived: false,
    displayOrder: Number.isFinite(Number(body.displayOrder)) ? Number(body.displayOrder) : 10,
    isPopular: Boolean(body.isPopular),
  });

  await recordAudit({
    req,
    adminId: admin._id,
    actorName: admin.name,
    actorEmail: admin.email,
    action: "featured_plan.created",
    module: "monetization",
    targetType: "FeaturedJobPlan",
    targetId: String(plan._id),
    targetLabel: plan.name,
    after: plan.toObject(),
  });
  return plan;
}

export async function adminUpdateFeaturedPlan(req: any, admin: any, planId: string, body: any) {
  if (!mongoose.isValidObjectId(planId)) throw new HttpError(400, "Invalid plan ID");
  const plan = await FeaturedJobPlan.findById(planId);
  if (!plan) throw new HttpError(404, "Featured job package not found");

  const before = plan.toObject();
  if (body.name !== undefined) plan.name = String(body.name).trim();
  if (body.description !== undefined) plan.description = String(body.description).trim();
  if (body.price !== undefined) {
    const p = Number(body.price);
    if (!Number.isFinite(p) || p < 0) throw new HttpError(400, "Invalid price");
    plan.price = p;
  }
  if (body.durationDays !== undefined) {
    const d = Math.floor(Number(body.durationDays));
    if (!Number.isFinite(d) || d < 1) throw new HttpError(400, "Invalid durationDays");
    plan.durationDays = d;
  }
  if (body.isActive !== undefined) plan.isActive = Boolean(body.isActive);
  if (body.isArchived !== undefined) {
    plan.isArchived = Boolean(body.isArchived);
    if (plan.isArchived) plan.isActive = false;
  }
  if (body.displayOrder !== undefined) plan.displayOrder = Number(body.displayOrder) || 0;
  if (body.isPopular !== undefined) plan.isPopular = Boolean(body.isPopular);

  await plan.save();

  await recordAudit({
    req,
    adminId: admin._id,
    actorName: admin.name,
    actorEmail: admin.email,
    action: "featured_plan.updated",
    module: "monetization",
    targetType: "FeaturedJobPlan",
    targetId: String(plan._id),
    targetLabel: plan.name,
    before,
    after: plan.toObject(),
  });
  return plan;
}

export async function adminListFeaturedPurchases() {
  const [purchases, revenueAgg] = await Promise.all([
    FeaturedJobPurchase.find({})
      .populate("employer", "companyName email")
      .populate("job", "jobTitle status isFeatured featuredUntil")
      .sort({ createdAt: -1, _id: -1 })
      .limit(100)
      .lean(),
    Payment.aggregate([
      {
        $match: {
          purpose: "featured_job",
          status: { $in: ["paid", "partially_refunded"] },
        },
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: { $subtract: ["$amount", "$refundedAmount"] } },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  return {
    purchases,
    totalRevenue: revenueAgg[0]?.totalRevenue || 0,
    totalPurchases: revenueAgg[0]?.count || 0,
  };
}

// ── Worker Credit Search & Detail ────────────────────────────────────────────

export async function adminSearchWorkersCredits(q = "", page = 1, limit = 20) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const filter: any = {};
  if (q.trim()) {
    const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }

  const [workers, total] = await Promise.all([
    Worker.find(filter)
      .select("name email phone status verified createdAt")
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Worker.countDocuments(filter),
  ]);

  const balances = await WorkerCreditBalance.find({
    worker: { $in: workers.map((w: any) => w._id) },
  }).lean();
  const balMap = new Map(balances.map((b: any) => [String(b.worker), b]));

  const items = workers.map((w: any) => {
    const b = balMap.get(String(w._id));
    const free = b ? b.freeCreditsRemaining : 5;
    const purchased = b ? b.purchasedCreditsRemaining : 0;
    return {
      ...w,
      freeCreditsRemaining: free,
      purchasedCreditsRemaining: purchased,
      totalAvailableCredits: free + purchased,
      totalCreditsConsumed: b?.totalCreditsConsumed ?? 0,
      totalCreditsExpired: b?.totalCreditsExpired ?? 0,
    };
  });

  return { items, total, page: safePage, limit: safeLimit };
}

export async function adminGetWorkerCreditDetail(workerId: string) {
  if (!mongoose.isValidObjectId(workerId)) throw new HttpError(400, "Invalid worker ID");
  const worker = await Worker.findById(workerId)
    .select("name email phone status verified createdAt")
    .lean();
  if (!worker) throw new HttpError(404, "Worker not found");
  const summary = await getWorkerCreditSummary(workerId);
  return { worker, ...summary };
}

// ── Employer Subscription Search & Detail ────────────────────────────────────

export async function adminSearchEmployersSubscriptions(q = "", page = 1, limit = 20) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const filter: any = {};
  if (q.trim()) {
    const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ companyName: rx }, { email: rx }, { contactName: rx }];
  }

  const [employers, total] = await Promise.all([
    Employer.find(filter)
      .select("companyName email contactName status verified createdAt")
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Employer.countDocuments(filter),
  ]);

  const empIds = employers.map((e: any) => e._id);
  const [subs, jobCounts] = await Promise.all([
    EmployerSubscription.find({
      employer: { $in: empIds },
      status: { $in: ["active", "suspended"] },
    })
      .sort({ createdAt: -1 })
      .lean(),
    Job.aggregate([
      { $match: { employer: { $in: empIds }, status: "active" } },
      { $group: { _id: "$employer", count: { $sum: 1 } } },
    ]),
  ]);

  const subMap = new Map<string, any>();
  for (const s of subs) {
    if (!subMap.has(String(s.employer))) subMap.set(String(s.employer), s);
  }
  const jobMap = new Map(jobCounts.map((j: any) => [String(j._id), j.count]));

  const items = employers.map((e: any) => {
    const sub = subMap.get(String(e._id));
    return {
      ...e,
      currentPlan: sub?.planSnapshot?.name || "Free Plan",
      planSlug: sub?.planSnapshot?.slug || "free",
      subscriptionStatus: sub?.status || "active",
      startDate: sub?.startDate || e.createdAt,
      expiryDate: sub?.expiryDate || null,
      activeJobCount: jobMap.get(String(e._id)) || 0,
      activeJobLimit: sub?.planSnapshot?.activeJobLimit || 1,
    };
  });

  return { items, total, page: safePage, limit: safeLimit };
}

export async function adminGetEmployerSubscriptionDetail(employerId: string) {
  if (!mongoose.isValidObjectId(employerId)) throw new HttpError(400, "Invalid employer ID");
  const employer = await (Employer as any).findById(employerId)
    .select("companyName email contactName phone status verified createdAt")
    .lean();
  if (!employer) throw new HttpError(404, "Employer not found");
  const summary = await getEmployerSubscriptionSummary(employerId);
  return { employer, ...summary };
}

// ── Payments, Refunds, Analytics, Audit Logs ─────────────────────────────────

export async function adminListPayments(query: {
  q?: string;
  status?: string;
  userType?: string;
  purpose?: string;
  planId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}) {
  const safeLimit = Math.min(100, Math.max(1, Number(query.limit) || 25));
  const safePage = Math.max(1, Number(query.page) || 1);
  const filter: any = {};

  if (query.status) filter.status = query.status;
  if (query.userType) filter.userType = query.userType;
  if (query.purpose) filter.purpose = query.purpose;
  if (query.planId && mongoose.isValidObjectId(query.planId)) {
    filter.planId = query.planId;
  }
  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) filter.createdAt.$gte = new Date(query.from);
    if (query.to) {
      const end = new Date(query.to);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }
  if (query.q?.trim()) {
    const rx = new RegExp(query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const orList: any[] = [
      { razorpayOrderId: rx },
      { razorpayPaymentId: rx },
      { "planSnapshot.name": rx },
    ];
    if (mongoose.isValidObjectId(query.q.trim())) {
      orList.push({ _id: query.q.trim() });
    }
    filter.$or = orList;
  }

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .populate("worker", "name email phone")
      .populate("employer", "companyName email contactName")
      .sort({ createdAt: -1, _id: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Payment.countDocuments(filter),
  ]);

  return { items, total, page: safePage, limit: safeLimit };
}

export async function adminListRefunds(page = 1, limit = 25) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 25));
  const safePage = Math.max(1, Number(page) || 1);
  const [items, total] = await Promise.all([
    Refund.find({})
      .populate("worker", "name email phone")
      .populate("employer", "companyName email")
      .populate("payment", "razorpayOrderId amount planSnapshot")
      .sort({ createdAt: -1, _id: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Refund.countDocuments({}),
  ]);
  return { items, total, page: safePage, limit: safeLimit };
}

export async function adminGetMonetizationAnalytics(days = 30) {
  const safeDays = Math.min(365, Math.max(7, Number(days) || 30));
  const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);

  const [dailyRevenue, planDistribution, creditActivity] = await Promise.all([
    Payment.aggregate([
      {
        $match: {
          createdAt: { $gte: since },
          status: { $in: ["paid", "partially_refunded"] },
        },
      },
      {
        $group: {
          _id: {
            date: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            purpose: "$purpose",
          },
          amount: { $sum: { $subtract: ["$amount", "$refundedAmount"] } },
          count: { $sum: 1 },
        },
      },
      { $sort: { "_id.date": 1 } },
    ]),
    EmployerSubscription.aggregate([
      { $match: { status: "active" } },
      {
        $group: {
          _id: "$planSnapshot.name",
          count: { $sum: 1 },
        },
      },
    ]),
    CreditTransaction.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: "$type",
          totalCredits: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  return { days: safeDays, dailyRevenue, planDistribution, creditActivity };
}

export async function adminListMonetizationAuditLogs(page = 1, limit = 40) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 40));
  const safePage = Math.max(1, Number(page) || 1);
  const filter = { module: "monetization" };
  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ occurredAt: -1, _id: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  return { items, total, page: safePage, limit: safeLimit };
}
