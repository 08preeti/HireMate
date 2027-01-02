import mongoose from "mongoose";
import Payment from "../models/Payment.js";
import Refund from "../models/Refund.js";
import WorkerCreditBalance from "../models/WorkerCreditBalance.js";
import CreditTransaction from "../models/CreditTransaction.js";
import EmployerSubscription from "../models/EmployerSubscription.js";
import EmployerSubscriptionPlan from "../models/EmployerSubscriptionPlan.js";
import FeaturedJobPurchase from "../models/FeaturedJobPurchase.js";
import Job from "../models/Job.js";
import { getRazorpayClient } from "./razorpayService.js";
import { recordAudit } from "./adminAuditService.js";
import { HttpError } from "../utils/httpError.js";

export async function processAdminRefund({
  req,
  admin,
  paymentId,
  amount,
  reason,
}: {
  req?: any;
  admin: any;
  paymentId: string;
  amount?: number;
  reason: string;
}) {
  if (!mongoose.isValidObjectId(paymentId)) {
    throw new HttpError(400, "Invalid payment ID");
  }
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) {
    throw new HttpError(400, "Refund reason is required");
  }

  const payment = await Payment.findById(paymentId);
  if (!payment) throw new HttpError(404, "Payment not found");

  if (!["paid", "partially_refunded"].includes(payment.status)) {
    throw new HttpError(
      400,
      `Cannot refund a payment with status "${payment.status}"`,
    );
  }
  if (!payment.razorpayPaymentId) {
    throw new HttpError(400, "Payment has no verified Razorpay payment ID");
  }

  const remainingRefundable = payment.amount - (payment.refundedAmount || 0);
  if (remainingRefundable <= 0) {
    throw new HttpError(409, "Payment has already been fully refunded");
  }

  const refundAmount =
    amount !== undefined && amount !== null ? Number(amount) : remainingRefundable;
  if (!Number.isFinite(refundAmount) || refundAmount <= 0 || refundAmount > remainingRefundable) {
    throw new HttpError(
      400,
      `Refund amount must be between 1 and ₹${remainingRefundable}`,
    );
  }

  // Prevent concurrent duplicate refund requests
  const pendingRefund = await Refund.findOne({
    payment: payment._id,
    status: "pending",
  });
  if (pendingRefund) {
    throw new HttpError(409, "A refund is already in progress for this payment");
  }

  const amountPaise = Math.round(refundAmount * 100);
  const refundRecord = await Refund.create({
    payment: payment._id,
    userType: payment.userType,
    worker: payment.worker ?? null,
    employer: payment.employer ?? null,
    purpose: payment.purpose,
    amount: refundAmount,
    amountPaise,
    razorpayPaymentId: payment.razorpayPaymentId,
    status: "pending",
    reason: cleanReason,
    adminId: admin._id,
    adminName: admin.name || "",
    adminEmail: admin.email || "",
  });

  let rzRefund;
  try {
    rzRefund = await getRazorpayClient().createRefund({
      paymentId: payment.razorpayPaymentId,
      amountPaise,
      notes: {
        reason: cleanReason,
        adminId: String(admin._id),
        paymentId: String(payment._id),
      },
    });
  } catch (err: any) {
    refundRecord.status = "failed";
    refundRecord.failureReason = err?.message || "Razorpay refund failed";
    await refundRecord.save();
    throw err;
  }

  // Apply policy impact after gateway refund succeeds
  let policyImpact = "";
  const now = new Date();

  if (payment.purpose === "worker_credit_pack" && payment.worker) {
    const balance = await WorkerCreditBalance.findOne({ worker: payment.worker });
    if (balance) {
      let revoked = 0;
      const lots = [...(balance.creditLots || [])];
      for (const lot of lots) {
        if (String(lot.paymentId) === String(payment._id) && lot.remainingCredits > 0) {
          revoked += lot.remainingCredits;
          lot.remainingCredits = 0;
          lot.expiredProcessedAt = now;
        }
      }
      if (revoked > 0) {
        const updated = await WorkerCreditBalance.findOneAndUpdate(
          { _id: balance._id },
          {
            $set: {
              creditLots: lots,
              purchasedCreditsRemaining: Math.max(
                0,
                balance.purchasedCreditsRemaining - revoked,
              ),
            },
          },
          { new: true },
        );
        await CreditTransaction.create({
          worker: payment.worker,
          type: "payment_refund",
          amount: -revoked,
          bucket: "purchased",
          balanceAfterFree: updated.freeCreditsRemaining,
          balanceAfterPurchased: updated.purchasedCreditsRemaining,
          balanceAfterTotal:
            updated.freeCreditsRemaining + updated.purchasedCreditsRemaining,
          payment: payment._id,
          adminId: admin._id,
          note: `Credits revoked due to refund: ${cleanReason}`,
          idempotencyKey: `refund:${String(refundRecord._id)}`,
        });
      }
      policyImpact = `Revoked ${revoked} remaining purchased credits from pack`;
    }
  } else if (payment.purpose === "employer_subscription" && payment.employer) {
    const sub = await EmployerSubscription.findOne({ payment: payment._id });
    if (sub && sub.status === "active") {
      sub.status = "cancelled";
      sub.downgradedAt = now;
      sub.adminNote = `Refunded: ${cleanReason}`;
      await sub.save();

      const freePlan = await EmployerSubscriptionPlan.findOne({
        $or: [{ isDefaultFree: true }, { slug: "free" }],
      });
      if (freePlan) {
        await EmployerSubscription.create({
          employer: payment.employer,
          plan: freePlan._id,
          planSnapshot: {
            slug: freePlan.slug,
            name: freePlan.name,
            monthlyPrice: freePlan.monthlyPrice,
            activeJobLimit: freePlan.activeJobLimit,
            applicationLimitPerJob: freePlan.applicationLimitPerJob ?? null,
            features: freePlan.features || [],
            durationDays: null,
            isDefaultFree: true,
          },
          status: "active",
          startDate: now,
          expiryDate: null,
          renewedFrom: sub._id,
        });
      }
      policyImpact = "Cancelled paid subscription and safely downgraded employer to Free Plan";
    }
  } else if (payment.purpose === "featured_job") {
    const purchase = await FeaturedJobPurchase.findOne({ payment: payment._id });
    if (purchase && purchase.status === "active") {
      purchase.status = "refunded";
      await purchase.save();
      await Job.updateOne(
        { _id: purchase.job, featuredPurchaseId: purchase._id },
        {
          $set: {
            isFeatured: false,
            featuredUntil: null,
            featuredPurchaseId: null,
          },
        },
      );
      policyImpact = "Removed featured placement from job";
    }
  }

  const newRefundedTotal = (payment.refundedAmount || 0) + refundAmount;
  const isFullRefund = newRefundedTotal >= payment.amount;

  payment.refundedAmount = newRefundedTotal;
  payment.status = isFullRefund ? "refunded" : "partially_refunded";
  await payment.save();

  refundRecord.razorpayRefundId = rzRefund.id;
  refundRecord.status = "processed";
  refundRecord.processedAt = now;
  refundRecord.policyImpact = policyImpact;
  await refundRecord.save();

  await recordAudit({
    req,
    adminId: admin._id,
    actorName: admin.name,
    actorEmail: admin.email,
    action: "payment.refunded",
    module: "monetization",
    targetType: "Payment",
    targetId: String(payment._id),
    details: {
      refundId: String(refundRecord._id),
      razorpayRefundId: rzRefund.id,
      refundAmount,
      reason: cleanReason,
      policyImpact,
    },
  });

  return refundRecord;
}
