import mongoose from "mongoose";
import Payment from "../models/Payment.js";
import WorkerCreditPlan from "../models/WorkerCreditPlan.js";
import EmployerSubscriptionPlan from "../models/EmployerSubscriptionPlan.js";
import FeaturedJobPlan from "../models/FeaturedJobPlan.js";
import {
  getRazorpayClient,
  getRazorpayPublicKey,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from "./razorpayService.js";
import { grantPurchasedCredits } from "./workerCreditService.js";
import { activatePaidSubscription } from "./employerSubscriptionService.js";
import {
  activateFeaturedJob,
  validateJobEligibleForFeatured,
} from "./featuredJobService.js";
import { ensureDefaultMonetizationPlans } from "./monetizationSeedService.js";
import { HttpError } from "../utils/httpError.js";

async function fulfillPayment(payment: any) {
  if (payment.fulfilledAt) return { alreadyFulfilled: true };

  if (payment.purpose === "worker_credit_pack") {
    await grantPurchasedCredits({
      workerId: payment.worker,
      paymentId: payment._id,
      planId: payment.planId,
      planSnapshot: payment.planSnapshot,
      credits: payment.creditsQuantity || payment.planSnapshot?.credits || 0,
      validityDays: payment.planSnapshot?.validityDays ?? null,
    });
  } else if (payment.purpose === "employer_subscription") {
    const plan = await EmployerSubscriptionPlan.findById(payment.planId);
    if (!plan) throw new HttpError(404, "Employer plan not found");
    await activatePaidSubscription({
      employerId: payment.employer,
      plan,
      paymentId: payment._id,
    });
  } else if (payment.purpose === "featured_job") {
    const plan = await FeaturedJobPlan.findById(payment.planId);
    if (!plan) throw new HttpError(404, "Featured job plan not found");
    await activateFeaturedJob({
      employerId: payment.employer,
      jobId: payment.targetJobId,
      plan,
      paymentId: payment._id,
    });
  }

  await Payment.updateOne(
    { _id: payment._id, fulfilledAt: null },
    { $set: { fulfilledAt: new Date() } },
  );
  return { alreadyFulfilled: false };
}

export async function createWorkerCreditOrder({
  workerId,
  planId,
}: {
  workerId: any;
  planId: string;
}) {
  await ensureDefaultMonetizationPlans();
  if (!mongoose.isValidObjectId(planId)) {
    throw new HttpError(400, "Invalid plan ID");
  }
  const plan = await WorkerCreditPlan.findById(planId);
  if (!plan || plan.isArchived || !plan.isActive) {
    throw new HttpError(404, "Credit plan is not available");
  }
  if (plan.isDefaultFree || plan.price <= 0) {
    throw new HttpError(400, "Free Plan cannot be purchased");
  }

  const amountPaise = Math.round(plan.price * 100);
  const receipt = `wk_${String(workerId).slice(-8)}_${Date.now()}`;
  const order = await getRazorpayClient().createOrder({
    amountPaise,
    currency: "INR",
    receipt,
    notes: {
      purpose: "worker_credit_pack",
      workerId: String(workerId),
      planId: String(plan._id),
    },
  });

  const payment = await Payment.create({
    userType: "worker",
    worker: workerId,
    purpose: "worker_credit_pack",
    planId: plan._id,
    planModel: "WorkerCreditPlan",
    planSnapshot: {
      slug: plan.slug,
      name: plan.name,
      price: plan.price,
      credits: plan.credits,
      validityDays: plan.validityDays ?? null,
    },
    amount: plan.price,
    amountPaise,
    currency: "INR",
    creditsQuantity: plan.credits,
    razorpayOrderId: order.id,
    status: "created",
  });

  return {
    paymentId: payment._id,
    razorpayOrderId: order.id,
    amount: plan.price,
    amountPaise,
    currency: "INR",
    keyId: getRazorpayPublicKey(),
    plan: payment.planSnapshot,
  };
}

export async function createEmployerSubscriptionOrder({
  employerId,
  planId,
}: {
  employerId: any;
  planId: string;
}) {
  await ensureDefaultMonetizationPlans();
  if (!mongoose.isValidObjectId(planId)) {
    throw new HttpError(400, "Invalid plan ID");
  }
  const plan = await EmployerSubscriptionPlan.findById(planId);
  if (!plan || plan.isArchived || !plan.isActive) {
    throw new HttpError(404, "Subscription plan is not available");
  }
  if (plan.isDefaultFree || plan.monthlyPrice <= 0) {
    throw new HttpError(400, "Free Plan does not require payment");
  }

  const amountPaise = Math.round(plan.monthlyPrice * 100);
  const receipt = `emp_${String(employerId).slice(-8)}_${Date.now()}`;
  const order = await getRazorpayClient().createOrder({
    amountPaise,
    currency: "INR",
    receipt,
    notes: {
      purpose: "employer_subscription",
      employerId: String(employerId),
      planId: String(plan._id),
    },
  });

  const payment = await Payment.create({
    userType: "employer",
    employer: employerId,
    purpose: "employer_subscription",
    planId: plan._id,
    planModel: "EmployerSubscriptionPlan",
    planSnapshot: {
      slug: plan.slug,
      name: plan.name,
      monthlyPrice: plan.monthlyPrice,
      activeJobLimit: plan.activeJobLimit,
      applicationLimitPerJob: plan.applicationLimitPerJob ?? null,
      durationDays: plan.durationDays ?? 30,
    },
    amount: plan.monthlyPrice,
    amountPaise,
    currency: "INR",
    razorpayOrderId: order.id,
    status: "created",
  });

  return {
    paymentId: payment._id,
    razorpayOrderId: order.id,
    amount: plan.monthlyPrice,
    amountPaise,
    currency: "INR",
    keyId: getRazorpayPublicKey(),
    plan: payment.planSnapshot,
  };
}

export async function createFeaturedJobOrder({
  employerId,
  jobId,
  planId,
}: {
  employerId: any;
  jobId: string;
  planId: string;
}) {
  await ensureDefaultMonetizationPlans();
  await validateJobEligibleForFeatured(employerId, jobId);

  if (!mongoose.isValidObjectId(planId)) {
    throw new HttpError(400, "Invalid featured package ID");
  }
  const plan = await FeaturedJobPlan.findById(planId);
  if (!plan || plan.isArchived || !plan.isActive) {
    throw new HttpError(404, "Featured job package is not available");
  }

  const amountPaise = Math.round(plan.price * 100);
  const receipt = `feat_${String(jobId).slice(-8)}_${Date.now()}`;
  const order = await getRazorpayClient().createOrder({
    amountPaise,
    currency: "INR",
    receipt,
    notes: {
      purpose: "featured_job",
      employerId: String(employerId),
      jobId: String(jobId),
      planId: String(plan._id),
    },
  });

  const payment = await Payment.create({
    userType: "employer",
    employer: employerId,
    purpose: "featured_job",
    planId: plan._id,
    planModel: "FeaturedJobPlan",
    planSnapshot: {
      slug: plan.slug,
      name: plan.name,
      durationDays: plan.durationDays,
      price: plan.price,
    },
    targetJobId: jobId,
    amount: plan.price,
    amountPaise,
    currency: "INR",
    razorpayOrderId: order.id,
    status: "created",
  });

  return {
    paymentId: payment._id,
    razorpayOrderId: order.id,
    amount: plan.price,
    amountPaise,
    currency: "INR",
    keyId: getRazorpayPublicKey(),
    plan: payment.planSnapshot,
    jobId,
  };
}

export async function verifyAndCompletePayment({
  actorId,
  actorType,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}: {
  actorId: any;
  actorType: "worker" | "employer";
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    throw new HttpError(400, "Missing Razorpay payment verification fields");
  }

  const payment = await Payment.findOne({ razorpayOrderId });
  if (!payment) throw new HttpError(404, "Payment order not found");

  if (payment.userType !== actorType) {
    throw new HttpError(403, "Not authorized for this payment");
  }
  const ownerId = actorType === "worker" ? payment.worker : payment.employer;
  if (String(ownerId) !== String(actorId)) {
    throw new HttpError(403, "Not authorized for this payment");
  }

  // Idempotent return if already paid and fulfilled
  if (payment.status === "paid" && payment.fulfilledAt) {
    if (payment.razorpayPaymentId && payment.razorpayPaymentId !== razorpayPaymentId) {
      throw new HttpError(409, "Order already paid with a different payment ID");
    }
    return { success: true, alreadyProcessed: true, payment };
  }

  // Replay guard: ensure this razorpayPaymentId isn't already attached to a different order
  const replay = await Payment.findOne({
    razorpayPaymentId,
    _id: { $ne: payment._id },
  });
  if (replay) {
    throw new HttpError(409, "Duplicate Razorpay payment ID detected");
  }

  const valid = verifyRazorpaySignature({
    orderId: razorpayOrderId,
    paymentId: razorpayPaymentId,
    signature: razorpaySignature,
  });

  if (!valid) {
    await Payment.updateOne(
      { _id: payment._id, status: { $ne: "paid" } },
      {
        $set: {
          status: "failed",
          failureReason: "Invalid Razorpay payment signature",
        },
      },
    );
    throw new HttpError(400, "Invalid payment signature");
  }

  const updated = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $in: ["created", "pending", "failed"] } },
    {
      $set: {
        status: "paid",
        razorpayPaymentId,
        razorpaySignature,
        paidAt: new Date(),
        failureReason: "",
      },
    },
    { new: true },
  );

  const targetPayment = updated || (await Payment.findById(payment._id));
  await fulfillPayment(targetPayment);

  return {
    success: true,
    alreadyProcessed: !updated,
    payment: await Payment.findById(payment._id).lean(),
  };
}

export async function markPaymentFailedOrCancelled({
  actorId,
  actorType,
  razorpayOrderId,
  status,
  reason,
}: {
  actorId: any;
  actorType: "worker" | "employer";
  razorpayOrderId: string;
  status: "failed" | "cancelled";
  reason?: string;
}) {
  const payment = await Payment.findOne({ razorpayOrderId });
  if (!payment) throw new HttpError(404, "Payment order not found");
  const ownerId = actorType === "worker" ? payment.worker : payment.employer;
  if (payment.userType !== actorType || String(ownerId) !== String(actorId)) {
    throw new HttpError(403, "Not authorized");
  }
  if (payment.status === "paid" || payment.status === "refunded") {
    return payment;
  }
  payment.status = status;
  payment.failureReason = String(reason || (status === "cancelled" ? "Cancelled by user" : "Payment failed")).slice(0, 300);
  await payment.save();
  return payment;
}

export async function processRazorpayWebhook({
  rawBody,
  signature,
  payload,
}: {
  rawBody: string | Buffer;
  signature: string;
  payload: any;
}) {
  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    throw new HttpError(400, "Invalid Razorpay webhook signature");
  }

  const event = String(payload?.event || "");
  const entity = payload?.payload?.payment?.entity;
  const orderId = entity?.order_id;
  const razorpayPaymentId = entity?.id;

  if (!orderId) {
    return { ignored: true, event };
  }

  const payment = await Payment.findOne({ razorpayOrderId: orderId });
  if (!payment) {
    return { ignored: true, event, reason: "order_not_found" };
  }

  if (event === "payment.captured" || event === "order.paid") {
    if (payment.status === "paid" && payment.fulfilledAt) {
      if (!payment.webhookVerified) {
        await Payment.updateOne({ _id: payment._id }, { $set: { webhookVerified: true } });
      }
      return { handled: true, duplicate: true, event };
    }

    await Payment.updateOne(
      { _id: payment._id, status: { $ne: "paid" } },
      {
        $set: {
          status: "paid",
          ...(razorpayPaymentId ? { razorpayPaymentId } : {}),
          paidAt: payment.paidAt || new Date(),
          webhookVerified: true,
          failureReason: "",
        },
      },
    );
    const fresh = await Payment.findById(payment._id);
    await fulfillPayment(fresh);
    return { handled: true, duplicate: false, event };
  }

  if (event === "payment.failed") {
    if (payment.status !== "paid" && payment.status !== "refunded") {
      await Payment.updateOne(
        { _id: payment._id },
        {
          $set: {
            status: "failed",
            failureReason: entity?.error_description || "Payment failed at gateway",
            webhookVerified: true,
          },
        },
      );
    }
    return { handled: true, event };
  }

  return { ignored: true, event };
}
