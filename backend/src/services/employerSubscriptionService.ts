import mongoose from "mongoose";
import EmployerSubscription from "../models/EmployerSubscription.js";
import EmployerSubscriptionPlan from "../models/EmployerSubscriptionPlan.js";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import Payment from "../models/Payment.js";
import FeaturedJobPurchase from "../models/FeaturedJobPurchase.js";
import { ensureDefaultMonetizationPlans } from "./monetizationSeedService.js";
import { recordAudit } from "./adminAuditService.js";
import { HttpError } from "../utils/httpError.js";

const DAY_MS = 24 * 60 * 60 * 1000;

function toPlanSnapshot(plan: any) {
  return {
    slug: plan.slug,
    name: plan.name,
    monthlyPrice: plan.monthlyPrice,
    activeJobLimit: plan.activeJobLimit,
    applicationLimitPerJob: plan.applicationLimitPerJob ?? null,
    features: Array.isArray(plan.features) ? [...plan.features] : [],
    durationDays: plan.durationDays ?? null,
    isDefaultFree: Boolean(plan.isDefaultFree),
  };
}

export async function ensureEmployerFreeSubscription(employerId: any) {
  if (mongoose.connection.readyState !== 1) return null;
  await ensureDefaultMonetizationPlans();
  const existing = await EmployerSubscription.findOne({
    employer: employerId,
    status: { $in: ["active", "suspended"] },
  }).sort({ createdAt: -1 });
  if (existing) return existing;

  const freePlan = await EmployerSubscriptionPlan.findOne({
    $or: [{ isDefaultFree: true }, { slug: "free" }],
  });
  if (!freePlan) {
    throw new HttpError(500, "Default employer Free Plan not initialized");
  }

  return EmployerSubscription.create({
    employer: employerId,
    plan: freePlan._id,
    planSnapshot: toPlanSnapshot(freePlan),
    status: "active",
    startDate: new Date(),
    expiryDate: null,
  });
}

export async function syncEmployerSubscriptionStatus(
  employerId: any,
  now = new Date(),
) {
  await ensureDefaultMonetizationPlans();
  const current = await EmployerSubscription.findOne({
    employer: employerId,
    status: { $in: ["active", "suspended"] },
  }).sort({ createdAt: -1 });

  if (!current) {
    return {
      subscription: await ensureEmployerFreeSubscription(employerId),
      justExpired: false,
    };
  }

  if (
    current.status === "active" &&
    current.expiryDate &&
    new Date(current.expiryDate).getTime() <= now.getTime()
  ) {
    // Safe downgrade: mark expired and assign Free Plan without deleting any jobs or applications.
    current.status = "expired";
    current.downgradedAt = now;
    await current.save();

    const freePlan = await EmployerSubscriptionPlan.findOne({
      $or: [{ isDefaultFree: true }, { slug: "free" }],
    });
    const downgraded = await EmployerSubscription.create({
      employer: employerId,
      plan: freePlan._id,
      planSnapshot: toPlanSnapshot(freePlan),
      status: "active",
      startDate: now,
      expiryDate: null,
      renewedFrom: current._id,
    });
    return { subscription: downgraded, justExpired: true, expiredSub: current };
  }

  return { subscription: current, justExpired: false };
}

export async function expireOverdueEmployerSubscriptions(now = new Date()) {
  const overdue = await EmployerSubscription.find({
    status: "active",
    expiryDate: { $ne: null, $lte: now },
  }).select("employer");

  let downgraded = 0;
  for (const sub of overdue) {
    const res = await syncEmployerSubscriptionStatus(sub.employer, now);
    if (res.justExpired) downgraded += 1;
  }
  return { downgraded };
}

export async function getEmployerSubscriptionSummary(employerId: any) {
  const now = new Date();
  const { subscription } = await syncEmployerSubscriptionStatus(employerId, now);

  const [activeJobCount, subscriptionHistory, paymentHistory, featuredPurchases, recentExpired] =
    await Promise.all([
      Job.countDocuments({ employer: employerId, status: "active" }),
      EmployerSubscription.find({ employer: employerId })
        .sort({ createdAt: -1, _id: -1 })
        .limit(20)
        .lean(),
      Payment.find({ employer: employerId })
        .sort({ createdAt: -1, _id: -1 })
        .limit(30)
        .lean(),
      FeaturedJobPurchase.find({ employer: employerId })
        .populate("job", "jobTitle status isFeatured featuredUntil")
        .sort({ createdAt: -1, _id: -1 })
        .limit(20)
        .lean(),
      EmployerSubscription.findOne({
        employer: employerId,
        status: "expired",
      })
        .sort({ downgradedAt: -1, updatedAt: -1 })
        .lean(),
    ]);

  const snap = subscription.planSnapshot;
  const activeJobLimit = snap.activeJobLimit ?? 1;
  const remainingJobAllowance = Math.max(0, activeJobLimit - activeJobCount);
  const daysRemaining = subscription.expiryDate
    ? Math.max(
        0,
        Math.ceil(
          (new Date(subscription.expiryDate).getTime() - now.getTime()) / DAY_MS,
        ),
      )
    : null;

  const notifications: Array<{
    type: "expiring_soon" | "expired" | "limit_reached" | "upgrade_recommended" | "suspended";
    severity: "info" | "warning" | "error";
    message: string;
  }> = [];

  if (subscription.status === "suspended") {
    notifications.push({
      type: "suspended",
      severity: "error",
      message:
        subscription.suspendedReason ||
        "Your subscription benefits are currently suspended by an administrator.",
    });
  }
  if (daysRemaining !== null && daysRemaining <= 5 && subscription.status === "active") {
    notifications.push({
      type: "expiring_soon",
      severity: "warning",
      message: `Your ${snap.name} expires in ${daysRemaining} day${daysRemaining === 1 ? "" : "s"}. Renew now to keep your active job limits.`,
    });
  }
  if (
    snap.isDefaultFree &&
    recentExpired &&
    recentExpired.downgradedAt &&
    now.getTime() - new Date(recentExpired.downgradedAt).getTime() <= 14 * DAY_MS
  ) {
    notifications.push({
      type: "expired",
      severity: "warning",
      message: `Your previous ${recentExpired.planSnapshot?.name || "paid"} plan expired and your account was safely moved to the Free Plan. Existing jobs and applicants remain intact.`,
    });
  }
  if (activeJobCount >= activeJobLimit) {
    notifications.push({
      type: "limit_reached",
      severity: "error",
      message: `Active job-post limit reached (${activeJobCount}/${activeJobLimit}). Upgrade your plan or close an active job to post more.`,
    });
  } else if (snap.isDefaultFree && activeJobCount >= 1) {
    notifications.push({
      type: "upgrade_recommended",
      severity: "info",
      message:
        "Upgrade to Starter, Business, or Enterprise for more active job posts and higher application limits.",
    });
  }

  return {
    subscription: {
      _id: subscription._id,
      planId: subscription.plan,
      planName: snap.name,
      planSlug: snap.slug,
      monthlyPrice: snap.monthlyPrice,
      status: subscription.status,
      startDate: subscription.startDate,
      expiryDate: subscription.expiryDate,
      daysRemaining,
      activeJobLimit,
      activeJobCount,
      remainingJobAllowance,
      applicationLimitPerJob: snap.applicationLimitPerJob ?? null,
      features: snap.features || [],
      isDefaultFree: Boolean(snap.isDefaultFree),
    },
    notifications,
    subscriptionHistory,
    paymentHistory,
    featuredPurchases,
  };
}

export async function assertEmployerCanCreateOrReopenJob(employerId: any) {
  if (mongoose.connection.readyState !== 1) return;
  const { subscription } = await syncEmployerSubscriptionStatus(employerId);
  if (subscription.status === "suspended") {
    throw new HttpError(
      403,
      "Your subscription is suspended. Please contact support.",
      { code: "SUBSCRIPTION_SUSPENDED" },
    );
  }
  const activeJobLimit = subscription.planSnapshot?.activeJobLimit ?? 1;
  const activeJobCount = await Job.countDocuments({
    employer: employerId,
    status: "active",
  });
  if (activeJobCount >= activeJobLimit) {
    throw new HttpError(
      403,
      `Active job-post limit reached (${activeJobCount}/${activeJobLimit} on ${subscription.planSnapshot?.name || "current plan"}). Upgrade your plan or manage existing active jobs.`,
      {
        code: "JOB_LIMIT_REACHED",
        activeJobCount,
        activeJobLimit,
        planName: subscription.planSnapshot?.name,
      },
    );
  }
}

export async function assertJobCanAcceptApplication(job: any) {
  if (mongoose.connection.readyState !== 1) return;
  if (!job?.employer) return;
  const { subscription } = await syncEmployerSubscriptionStatus(job.employer);
  const limit = subscription?.planSnapshot?.applicationLimitPerJob;
  if (limit === null || limit === undefined) return;

  const currentCount = await Application.countDocuments({
    job: job._id,
    status: { $nin: ["withdrawn", "cancelled"] },
  });
  if (currentCount >= limit) {
    throw new HttpError(
      403,
      "This job has reached the maximum number of applications allowed under the employer's current plan.",
      { code: "JOB_APPLICATION_LIMIT_REACHED", applicationLimit: limit },
    );
  }
}

export async function activatePaidSubscription({
  employerId,
  plan,
  paymentId,
}: {
  employerId: any;
  plan: any;
  paymentId: any;
}) {
  const existingForPayment = await EmployerSubscription.findOne({
    payment: paymentId,
  });
  if (existingForPayment) return existingForPayment;

  const now = new Date();
  const current = await EmployerSubscription.findOne({
    employer: employerId,
    status: "active",
  }).sort({ createdAt: -1 });

  const durationDays = plan.durationDays || 30;
  let baseDate = now;
  // If renewing the exact same paid plan while still active, extend from existing expiryDate
  if (
    current &&
    !current.planSnapshot?.isDefaultFree &&
    String(current.plan) === String(plan._id) &&
    current.expiryDate &&
    new Date(current.expiryDate).getTime() > now.getTime()
  ) {
    baseDate = new Date(current.expiryDate);
  }

  const expiryDate = new Date(baseDate.getTime() + durationDays * DAY_MS);

  if (current) {
    current.status = "downgraded";
    current.downgradedAt = now;
    await current.save();
  }

  try {
    return await EmployerSubscription.create({
      employer: employerId,
      plan: plan._id,
      planSnapshot: toPlanSnapshot(plan),
      status: "active",
      startDate: now,
      expiryDate,
      payment: paymentId,
      renewedFrom: current?._id ?? null,
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      return EmployerSubscription.findOne({ payment: paymentId });
    }
    throw err;
  }
}

export async function adminManageEmployerSubscription({
  req,
  admin,
  employerId,
  action,
  planId,
  extendDays,
  reason,
}: {
  req?: any;
  admin: any;
  employerId: string;
  action: "extend" | "change_plan" | "suspend" | "reactivate";
  planId?: string;
  extendDays?: number;
  reason: string;
}) {
  if (!mongoose.isValidObjectId(employerId)) {
    throw new HttpError(400, "Invalid employer ID");
  }
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) {
    throw new HttpError(400, "Admin reason is required");
  }

  await ensureEmployerFreeSubscription(employerId);
  const current = await EmployerSubscription.findOne({
    employer: employerId,
    status: { $in: ["active", "suspended"] },
  }).sort({ createdAt: -1 });

  const beforeState = current
    ? {
        planName: current.planSnapshot?.name,
        status: current.status,
        expiryDate: current.expiryDate,
      }
    : null;

  const now = new Date();
  let updated = current;

  if (action === "extend") {
    const days = Math.floor(Number(extendDays));
    if (!Number.isFinite(days) || days <= 0) {
      throw new HttpError(400, "extendDays must be a positive integer");
    }
    if (!current || current.planSnapshot?.isDefaultFree) {
      throw new HttpError(
        400,
        "Cannot extend validity on the Free Plan; change to a paid plan first.",
      );
    }
    const base =
      current.expiryDate && new Date(current.expiryDate).getTime() > now.getTime()
        ? new Date(current.expiryDate)
        : now;
    current.expiryDate = new Date(base.getTime() + days * DAY_MS);
    current.adminNote = cleanReason;
    updated = await current.save();
  } else if (action === "change_plan") {
    if (!planId || !mongoose.isValidObjectId(planId)) {
      throw new HttpError(400, "Valid planId is required");
    }
    const plan = await EmployerSubscriptionPlan.findById(planId);
    if (!plan || plan.isArchived) {
      throw new HttpError(404, "Subscription plan not found");
    }
    if (current) {
      current.status = "downgraded";
      current.downgradedAt = now;
      await current.save();
    }
    const expiryDate =
      plan.isDefaultFree || !plan.durationDays
        ? null
        : new Date(now.getTime() + plan.durationDays * DAY_MS);
    updated = await EmployerSubscription.create({
      employer: employerId,
      plan: plan._id,
      planSnapshot: toPlanSnapshot(plan),
      status: "active",
      startDate: now,
      expiryDate,
      renewedFrom: current?._id ?? null,
      adminNote: cleanReason,
    });
  } else if (action === "suspend") {
    if (!current) throw new HttpError(404, "Subscription not found");
    current.status = "suspended";
    current.suspendedReason = cleanReason;
    current.suspendedAt = now;
    updated = await current.save();
  } else if (action === "reactivate") {
    if (!current) throw new HttpError(404, "Subscription not found");
    current.status = "active";
    current.suspendedReason = "";
    current.suspendedAt = null;
    current.adminNote = cleanReason;
    updated = await current.save();
  } else {
    throw new HttpError(400, "Unsupported subscription action");
  }

  await recordAudit({
    req,
    adminId: admin?._id,
    actorName: admin?.name,
    actorEmail: admin?.email,
    action: `employer_subscription.${action}`,
    module: "monetization",
    targetType: "Employer",
    targetId: employerId,
    details: { action, extendDays, planId, reason: cleanReason },
    before: beforeState,
    after: updated
      ? {
          planName: updated.planSnapshot?.name,
          status: updated.status,
          expiryDate: updated.expiryDate,
        }
      : null,
  });

  return updated;
}
