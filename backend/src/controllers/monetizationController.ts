import WorkerCreditPlan from "../models/WorkerCreditPlan.js";
import EmployerSubscriptionPlan from "../models/EmployerSubscriptionPlan.js";
import { ensureDefaultMonetizationPlans } from "../services/monetizationSeedService.js";
import { getWorkerCreditSummary } from "../services/workerCreditService.js";
import { getEmployerSubscriptionSummary } from "../services/employerSubscriptionService.js";
import {
  getEmployerFeaturedHistory,
  listActiveFeaturedPlans,
} from "../services/featuredJobService.js";
import {
  createEmployerSubscriptionOrder,
  createFeaturedJobOrder,
  createWorkerCreditOrder,
  markPaymentFailedOrCancelled,
  processRazorpayWebhook,
  verifyAndCompletePayment,
} from "../services/paymentService.js";
import { isRazorpayConfigured } from "../services/razorpayService.js";
import { sendError } from "../utils/httpError.js";

// ── Worker ───────────────────────────────────────────────────────────────────

export async function getWorkerPlans(_req, res) {
  try {
    await ensureDefaultMonetizationPlans();
    const plans = await WorkerCreditPlan.find({
      isArchived: false,
      $or: [{ isActive: true }, { isDefaultFree: true }],
    })
      .sort({ displayOrder: 1, price: 1 })
      .lean();
    res.json({
      success: true,
      plans,
      razorpayConfigured: isRazorpayConfigured(),
    });
  } catch (err) {
    sendError(res, err, "Failed to load worker plans");
  }
}

export async function getWorkerCredits(req, res) {
  try {
    const summary = await getWorkerCreditSummary(req.auth.id);
    res.json({ success: true, ...summary });
  } catch (err) {
    sendError(res, err, "Failed to load credit balance");
  }
}

export async function createWorkerOrder(req, res) {
  try {
    const order = await createWorkerCreditOrder({
      workerId: req.auth.id,
      planId: req.body?.planId,
    });
    res.status(201).json({ success: true, ...order });
  } catch (err) {
    sendError(res, err, "Failed to create payment order");
  }
}

export async function verifyWorkerPayment(req, res) {
  try {
    const result = await verifyAndCompletePayment({
      actorId: req.auth.id,
      actorType: "worker",
      razorpayOrderId: req.body?.razorpayOrderId,
      razorpayPaymentId: req.body?.razorpayPaymentId,
      razorpaySignature: req.body?.razorpaySignature,
    });
    const summary = await getWorkerCreditSummary(req.auth.id);
    res.json({ ...result, credits: summary });
  } catch (err) {
    sendError(res, err, "Payment verification failed");
  }
}

export async function reportWorkerPaymentFailure(req, res) {
  try {
    const payment = await markPaymentFailedOrCancelled({
      actorId: req.auth.id,
      actorType: "worker",
      razorpayOrderId: req.body?.razorpayOrderId,
      status: req.body?.status === "cancelled" ? "cancelled" : "failed",
      reason: req.body?.reason,
    });
    res.json({ success: true, payment });
  } catch (err) {
    sendError(res, err, "Failed to update payment status");
  }
}

// ── Employer ─────────────────────────────────────────────────────────────────

export async function getEmployerPlans(_req, res) {
  try {
    await ensureDefaultMonetizationPlans();
    const plans = await EmployerSubscriptionPlan.find({
      isArchived: false,
      $or: [{ isActive: true }, { isDefaultFree: true }],
    })
      .sort({ displayOrder: 1, monthlyPrice: 1 })
      .lean();
    res.json({
      success: true,
      plans,
      razorpayConfigured: isRazorpayConfigured(),
    });
  } catch (err) {
    sendError(res, err, "Failed to load employer plans");
  }
}

export async function getEmployerSubscription(req, res) {
  try {
    const summary = await getEmployerSubscriptionSummary(req.auth.id);
    res.json({ success: true, ...summary });
  } catch (err) {
    sendError(res, err, "Failed to load subscription");
  }
}

export async function createEmployerOrder(req, res) {
  try {
    const order = await createEmployerSubscriptionOrder({
      employerId: req.auth.id,
      planId: req.body?.planId,
    });
    res.status(201).json({ success: true, ...order });
  } catch (err) {
    sendError(res, err, "Failed to create subscription order");
  }
}

export async function verifyEmployerPayment(req, res) {
  try {
    const result = await verifyAndCompletePayment({
      actorId: req.auth.id,
      actorType: "employer",
      razorpayOrderId: req.body?.razorpayOrderId,
      razorpayPaymentId: req.body?.razorpayPaymentId,
      razorpaySignature: req.body?.razorpaySignature,
    });
    const summary = await getEmployerSubscriptionSummary(req.auth.id);
    res.json({ ...result, ...summary });
  } catch (err) {
    sendError(res, err, "Payment verification failed");
  }
}

export async function reportEmployerPaymentFailure(req, res) {
  try {
    const payment = await markPaymentFailedOrCancelled({
      actorId: req.auth.id,
      actorType: "employer",
      razorpayOrderId: req.body?.razorpayOrderId,
      status: req.body?.status === "cancelled" ? "cancelled" : "failed",
      reason: req.body?.reason,
    });
    res.json({ success: true, payment });
  } catch (err) {
    sendError(res, err, "Failed to update payment status");
  }
}

export async function getFeaturedPackages(_req, res) {
  try {
    const plans = await listActiveFeaturedPlans();
    res.json({
      success: true,
      plans,
      razorpayConfigured: isRazorpayConfigured(),
    });
  } catch (err) {
    sendError(res, err, "Failed to load featured job packages");
  }
}

export async function createFeaturedOrder(req, res) {
  try {
    const order = await createFeaturedJobOrder({
      employerId: req.auth.id,
      jobId: req.body?.jobId,
      planId: req.body?.planId,
    });
    res.status(201).json({ success: true, ...order });
  } catch (err) {
    sendError(res, err, "Failed to create featured job order");
  }
}

export async function getEmployerFeaturedPurchases(req, res) {
  try {
    const purchases = await getEmployerFeaturedHistory(req.auth.id);
    res.json({ success: true, purchases });
  } catch (err) {
    sendError(res, err, "Failed to load featured job purchases");
  }
}

// ── Razorpay Webhook ─────────────────────────────────────────────────────────

export async function razorpayWebhook(req, res) {
  try {
    const signature = String(req.headers["x-razorpay-signature"] || "");
    const rawBody =
      req.rawBody !== undefined ? req.rawBody : JSON.stringify(req.body || {});
    const result = await processRazorpayWebhook({
      rawBody,
      signature,
      payload: req.body,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    sendError(res, err, "Webhook processing failed");
  }
}
