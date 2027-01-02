import mongoose from "mongoose";
import FeaturedJobPlan from "../models/FeaturedJobPlan.js";
import FeaturedJobPurchase from "../models/FeaturedJobPurchase.js";
import Job from "../models/Job.js";
import { ensureDefaultMonetizationPlans } from "./monetizationSeedService.js";
import { HttpError } from "../utils/httpError.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function listActiveFeaturedPlans() {
  await ensureDefaultMonetizationPlans();
  return FeaturedJobPlan.find({ isArchived: false, isActive: true })
    .sort({ displayOrder: 1, price: 1 })
    .lean();
}

export async function validateJobEligibleForFeatured(
  employerId: any,
  jobId: string,
) {
  if (!mongoose.isValidObjectId(jobId)) {
    throw new HttpError(400, "Invalid job ID");
  }
  const job = await Job.findById(jobId);
  if (!job) throw new HttpError(404, "Job not found");
  if (String(job.employer) !== String(employerId)) {
    throw new HttpError(403, "You can only feature your own jobs");
  }
  if (job.status !== "active") {
    throw new HttpError(400, "Only active jobs can be featured");
  }
  if (job.moderationStatus === "rejected" || job.moderationStatus === "suspended") {
    throw new HttpError(400, "This job is not eligible for featured placement");
  }
  return job;
}

export async function activateFeaturedJob({
  employerId,
  jobId,
  plan,
  paymentId,
}: {
  employerId: any;
  jobId: any;
  plan: any;
  paymentId: any;
}) {
  const existing = await FeaturedJobPurchase.findOne({ payment: paymentId });
  if (existing) return existing;

  const now = new Date();
  const job = await Job.findById(jobId);
  if (!job) throw new HttpError(404, "Job not found");

  // If job is already featured and still active, extend from featuredUntil
  const base =
    job.isFeatured &&
    job.featuredUntil &&
    new Date(job.featuredUntil).getTime() > now.getTime()
      ? new Date(job.featuredUntil)
      : now;
  const expiresAt = new Date(base.getTime() + plan.durationDays * DAY_MS);

  let purchase;
  try {
    purchase = await FeaturedJobPurchase.create({
      employer: employerId,
      job: jobId,
      plan: plan._id,
      planSnapshot: {
        slug: plan.slug,
        name: plan.name,
        durationDays: plan.durationDays,
        price: plan.price,
      },
      payment: paymentId,
      status: "active",
      startsAt: now,
      expiresAt,
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      return FeaturedJobPurchase.findOne({ payment: paymentId });
    }
    throw err;
  }

  await Job.updateOne(
    { _id: jobId },
    {
      $set: {
        isFeatured: true,
        featuredUntil: expiresAt,
        featuredPurchaseId: purchase._id,
      },
    },
  );

  return purchase;
}

export async function expireFeaturedJobs(now = new Date()) {
  if (mongoose.connection.readyState !== 1) {
    return { expiredPurchases: 0, clearedJobs: 0 };
  }
  const expiredPurchases = await FeaturedJobPurchase.updateMany(
    { status: "active", expiresAt: { $lte: now } },
    { $set: { status: "expired" } },
  );

  const clearedJobs = await Job.updateMany(
    { isFeatured: true, featuredUntil: { $ne: null, $lte: now } },
    {
      $set: {
        isFeatured: false,
        featuredUntil: null,
        featuredPurchaseId: null,
      },
    },
  );

  return {
    expiredPurchases: expiredPurchases.modifiedCount || 0,
    clearedJobs: clearedJobs.modifiedCount || 0,
  };
}

export async function getEmployerFeaturedHistory(employerId: any) {
  await expireFeaturedJobs();
  return FeaturedJobPurchase.find({ employer: employerId })
    .populate("job", "jobTitle status isFeatured featuredUntil")
    .sort({ createdAt: -1, _id: -1 })
    .lean();
}
