import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import WorkerCreditBalance from "../models/WorkerCreditBalance.js";
import WorkerCreditPlan from "../models/WorkerCreditPlan.js";
import CreditTransaction from "../models/CreditTransaction.js";
import Payment from "../models/Payment.js";
import { ensureDefaultMonetizationPlans } from "./monetizationSeedService.js";
import { recordAudit } from "./adminAuditService.js";
import { HttpError } from "../utils/httpError.js";

const DAY_MS = 24 * 60 * 60 * 1000;

function computeLowCreditAlert(totalAvailable: number) {
  if (totalAvailable <= 0) return "empty_0";
  if (totalAvailable === 1) return "warning_1";
  if (totalAvailable <= 3) return "low_3";
  return "none";
}

function isLotActive(lot: any, now: Date) {
  if (!lot || lot.remainingCredits <= 0) return false;
  if (!lot.expiresAt) return true;
  return new Date(lot.expiresAt).getTime() > now.getTime();
}

export async function ensureWorkerFreeCredits(workerId: any, session?: any) {
  if (mongoose.connection.readyState !== 1) return null;
  await ensureDefaultMonetizationPlans();
  const existing = await WorkerCreditBalance.findOne({ worker: workerId }).session(
    session || null,
  );
  if (existing?.freeCreditsGranted) return existing;

  const freePlan = await WorkerCreditPlan.findOne({
    $or: [{ isDefaultFree: true }, { slug: "free" }],
  }).session(session || null);
  const freeAmount = freePlan?.credits ?? 5;
  const now = new Date();
  const freeLot = {
    lotId: `free-${String(workerId)}`,
    source: "free",
    planId: freePlan?._id ?? null,
    planName: freePlan?.name ?? "Free",
    initialCredits: freeAmount,
    remainingCredits: freeAmount,
    grantedAt: now,
    expiresAt: null,
    expiredProcessedAt: null,
    paymentId: null,
  };

  let balanceDoc;
  try {
    balanceDoc = await WorkerCreditBalance.findOneAndUpdate(
      { worker: workerId, freeCreditsGranted: { $ne: true } },
      {
        $setOnInsert: {
          worker: workerId,
          purchasedCreditsRemaining: 0,
          totalCreditsConsumed: 0,
          totalCreditsExpired: 0,
        },
        $set: {
          freeCreditsGranted: true,
          freeCreditsGrantedAt: now,
          freeCreditsRemaining: freeAmount,
        },
        $push: { creditLots: freeLot },
      },
      { upsert: true, new: true, session: session || undefined },
    );
  } catch (err: any) {
    if (err?.code === 11000) {
      return WorkerCreditBalance.findOne({ worker: workerId }).session(
        session || null,
      );
    }
    throw err;
  }

  if (balanceDoc) {
    try {
      await CreditTransaction.create(
        [
          {
            worker: workerId,
            type: "free_grant",
            amount: freeAmount,
            bucket: "free",
            balanceAfterFree: balanceDoc.freeCreditsRemaining,
            balanceAfterPurchased: balanceDoc.purchasedCreditsRemaining,
            balanceAfterTotal:
              balanceDoc.freeCreditsRemaining +
              balanceDoc.purchasedCreditsRemaining,
            plan: freePlan?._id ?? null,
            planSnapshot: freePlan
              ? {
                  name: freePlan.name,
                  price: freePlan.price,
                  credits: freePlan.credits,
                  validityDays: freePlan.validityDays ?? null,
                }
              : { name: "Free", price: 0, credits: freeAmount, validityDays: null },
            note: "Initial lifetime free application credits",
            expiresAt: null,
            idempotencyKey: `free_grant:${String(workerId)}`,
          },
        ],
        { session: session || undefined },
      );
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
    }
  }
  return balanceDoc;
}

export async function expireOverdueLots(workerId: any, now = new Date()) {
  const balance = await WorkerCreditBalance.findOne({ worker: workerId });
  if (!balance) return null;

  const overdueLots = (balance.creditLots || []).filter(
    (lot: any) =>
      lot.source !== "free" &&
      lot.remainingCredits > 0 &&
      lot.expiresAt &&
      new Date(lot.expiresAt).getTime() <= now.getTime() &&
      !lot.expiredProcessedAt,
  );

  if (!overdueLots.length) return balance;

  let totalExpiredNow = 0;
  for (const lot of overdueLots) {
    const expiredAmount = lot.remainingCredits;
    const updated = await WorkerCreditBalance.findOneAndUpdate(
      {
        worker: workerId,
        creditLots: {
          $elemMatch: {
            lotId: lot.lotId,
            remainingCredits: { $gte: 1 },
            expiredProcessedAt: null,
          },
        },
      },
      {
        $set: {
          "creditLots.$.remainingCredits": 0,
          "creditLots.$.expiredProcessedAt": now,
        },
        $inc: {
          purchasedCreditsRemaining: -expiredAmount,
          totalCreditsExpired: expiredAmount,
        },
      },
      { new: true },
    );

    if (updated) {
      totalExpiredNow += expiredAmount;
      // Guard against any drift
      if (updated.purchasedCreditsRemaining < 0) {
        await WorkerCreditBalance.updateOne(
          { _id: updated._id, purchasedCreditsRemaining: { $lt: 0 } },
          { $set: { purchasedCreditsRemaining: 0 } },
        );
      }
      try {
        await CreditTransaction.create({
          worker: workerId,
          type: "expiration",
          amount: -expiredAmount,
          bucket: "purchased",
          balanceAfterFree: updated.freeCreditsRemaining,
          balanceAfterPurchased: Math.max(0, updated.purchasedCreditsRemaining),
          balanceAfterTotal:
            updated.freeCreditsRemaining +
            Math.max(0, updated.purchasedCreditsRemaining),
          plan: lot.planId ?? null,
          planSnapshot: lot.planName
            ? { name: lot.planName, credits: lot.initialCredits }
            : undefined,
          note: `Expired credits from ${lot.planName || "credit pack"}`,
          expiresAt: lot.expiresAt,
          idempotencyKey: `expire:${String(workerId)}:${lot.lotId}`,
        });
      } catch (err: any) {
        if (err?.code !== 11000) throw err;
      }
    }
  }

  return totalExpiredNow > 0
    ? WorkerCreditBalance.findOne({ worker: workerId })
    : balance;
}

export async function expireAllOverdueWorkerCredits(now = new Date()) {
  const candidates = await WorkerCreditBalance.find({
    creditLots: {
      $elemMatch: {
        remainingCredits: { $gt: 0 },
        expiresAt: { $lte: now },
        expiredProcessedAt: null,
      },
    },
  })
    .select("worker")
    .lean();

  let processed = 0;
  for (const row of candidates) {
    await expireOverdueLots(row.worker, now);
    processed += 1;
  }
  return { processed };
}

export async function getWorkerCreditSummary(workerId: any) {
  await ensureWorkerFreeCredits(workerId);
  const now = new Date();
  const balance = await expireOverdueLots(workerId, now);

  const freeCreditsRemaining = balance?.freeCreditsRemaining ?? 0;
  const activePurchasedLots = (balance?.creditLots || []).filter(
    (lot: any) => lot.source !== "free" && isLotActive(lot, now),
  );
  const purchasedCreditsRemaining = activePurchasedLots.reduce(
    (sum: number, lot: any) => sum + lot.remainingCredits,
    0,
  );

  // Heal cached counter if needed
  if (balance && balance.purchasedCreditsRemaining !== purchasedCreditsRemaining) {
    await WorkerCreditBalance.updateOne(
      { _id: balance._id },
      { $set: { purchasedCreditsRemaining } },
    );
  }

  const totalAvailable = freeCreditsRemaining + purchasedCreditsRemaining;
  const soonThreshold = new Date(now.getTime() + 7 * DAY_MS);
  const expiringCredits = activePurchasedLots
    .filter(
      (lot: any) =>
        lot.expiresAt && new Date(lot.expiresAt).getTime() <= soonThreshold.getTime(),
    )
    .reduce((sum: number, lot: any) => sum + lot.remainingCredits, 0);

  const [transactions, purchases] = await Promise.all([
    CreditTransaction.find({ worker: workerId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .lean(),
    Payment.find({
      worker: workerId,
      purpose: "worker_credit_pack",
    })
      .sort({ createdAt: -1, _id: -1 })
      .limit(20)
      .lean(),
  ]);

  return {
    availableCredits: totalAvailable,
    freeCreditsRemaining,
    purchasedCreditsRemaining,
    totalCreditsConsumed: balance?.totalCreditsConsumed ?? 0,
    totalCreditsExpired: balance?.totalCreditsExpired ?? 0,
    expiringCredits,
    lowCreditAlert: computeLowCreditAlert(totalAvailable),
    activeLots: activePurchasedLots.map((lot: any) => ({
      lotId: lot.lotId,
      source: lot.source,
      planName: lot.planName,
      initialCredits: lot.initialCredits,
      remainingCredits: lot.remainingCredits,
      grantedAt: lot.grantedAt,
      expiresAt: lot.expiresAt,
    })),
    transactions,
    purchases,
  };
}

export async function consumeCreditForApplication({
  workerId,
  jobId,
  applicationId,
  session,
}: {
  workerId: any;
  jobId: any;
  applicationId: any;
  session?: any;
}) {
  if (mongoose.connection.readyState !== 1) return null;
  await ensureWorkerFreeCredits(workerId, session);
  const now = new Date();
  if (!session) {
    await expireOverdueLots(workerId, now);
  }

  const txIdempotencyKey = `app:${String(applicationId)}`;
  const alreadyDeducted = await CreditTransaction.findOne({
    idempotencyKey: txIdempotencyKey,
  }).session(session || null);
  if (alreadyDeducted) return alreadyDeducted;

  // Retry loop for optimistic concurrency on credit lots
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const balance = await WorkerCreditBalance.findOne({ worker: workerId }).session(
      session || null,
    );
    if (!balance) {
      throw new HttpError(402, "No application credits remaining", {
        code: "INSUFFICIENT_CREDITS",
      });
    }

    // 1. Prefer free credits first (first 5 applications use free credits)
    if (balance.freeCreditsRemaining >= 1) {
      const freeLot = (balance.creditLots || []).find(
        (l: any) => l.source === "free" && l.remainingCredits >= 1,
      );
      const query: any = {
        worker: workerId,
        freeCreditsRemaining: { $gte: 1 },
      };
      const update: any = {
        $inc: { freeCreditsRemaining: -1, totalCreditsConsumed: 1 },
      };
      if (freeLot) {
        query.creditLots = {
          $elemMatch: { lotId: freeLot.lotId, remainingCredits: { $gte: 1 } },
        };
        update.$inc["creditLots.$.remainingCredits"] = -1;
      }

      const updated = await WorkerCreditBalance.findOneAndUpdate(query, update, {
        new: true,
        session: session || undefined,
      });

      if (updated) {
        const tx = await CreditTransaction.create(
          [
            {
              worker: workerId,
              type: "application_deduction",
              amount: -1,
              bucket: "free",
              balanceAfterFree: updated.freeCreditsRemaining,
              balanceAfterPurchased: updated.purchasedCreditsRemaining,
              balanceAfterTotal:
                updated.freeCreditsRemaining + updated.purchasedCreditsRemaining,
              job: jobId,
              application: applicationId,
              note: "Job application credit deducted (Free credits)",
              idempotencyKey: txIdempotencyKey,
            },
          ],
          { session: session || undefined },
        );
        return tx[0];
      }
      continue;
    }

    // 2. Otherwise use earliest-expiring active purchased credit lot
    const eligibleLots = (balance.creditLots || [])
      .filter((lot: any) => lot.source !== "free" && isLotActive(lot, now))
      .sort((a: any, b: any) => {
        if (!a.expiresAt && !b.expiresAt) return 0;
        if (!a.expiresAt) return 1;
        if (!b.expiresAt) return -1;
        return new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime();
      });

    if (!eligibleLots.length) {
      throw new HttpError(
        402,
        "You have 0 application credits remaining. Purchase a credit pack to apply for jobs.",
        { code: "INSUFFICIENT_CREDITS" },
      );
    }

    const targetLot = eligibleLots[0];
    const updated = await WorkerCreditBalance.findOneAndUpdate(
      {
        worker: workerId,
        purchasedCreditsRemaining: { $gte: 1 },
        creditLots: {
          $elemMatch: {
            lotId: targetLot.lotId,
            remainingCredits: { $gte: 1 },
            $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
          },
        },
      },
      {
        $inc: {
          purchasedCreditsRemaining: -1,
          totalCreditsConsumed: 1,
          "creditLots.$.remainingCredits": -1,
        },
      },
      { new: true, session: session || undefined },
    );

    if (updated) {
      const tx = await CreditTransaction.create(
        [
          {
            worker: workerId,
            type: "application_deduction",
            amount: -1,
            bucket: "purchased",
            balanceAfterFree: updated.freeCreditsRemaining,
            balanceAfterPurchased: updated.purchasedCreditsRemaining,
            balanceAfterTotal:
              updated.freeCreditsRemaining + updated.purchasedCreditsRemaining,
            job: jobId,
            application: applicationId,
            plan: targetLot.planId ?? null,
            note: `Job application credit deducted (${targetLot.planName || "Purchased"})`,
            expiresAt: targetLot.expiresAt ?? null,
            idempotencyKey: txIdempotencyKey,
          },
        ],
        { session: session || undefined },
      );
      return tx[0];
    }
  }

  throw new HttpError(
    409,
    "Could not deduct application credit due to concurrent update. Please try again.",
  );
}

export async function compensateFailedApplicationCredit({
  workerId,
  jobId,
  applicationId,
  bucket,
}: {
  workerId: any;
  jobId: any;
  applicationId: any;
  bucket: "free" | "purchased";
}) {
  if (mongoose.connection.readyState !== 1) return;
  const incField =
    bucket === "free" ? "freeCreditsRemaining" : "purchasedCreditsRemaining";
  const updated = await WorkerCreditBalance.findOneAndUpdate(
    { worker: workerId, totalCreditsConsumed: { $gte: 1 } },
    { $inc: { [incField]: 1, totalCreditsConsumed: -1 } },
    { new: true },
  );
  if (updated) {
    await CreditTransaction.create({
      worker: workerId,
      type: "application_refund",
      amount: 1,
      bucket,
      balanceAfterFree: updated.freeCreditsRemaining,
      balanceAfterPurchased: updated.purchasedCreditsRemaining,
      balanceAfterTotal:
        updated.freeCreditsRemaining + updated.purchasedCreditsRemaining,
      job: jobId,
      application: applicationId,
      note: "Credit restored after failed application submission",
      idempotencyKey: `app_refund:${String(applicationId)}`,
    }).catch(() => {});
  }
}

export async function grantPurchasedCredits({
  workerId,
  paymentId,
  planId,
  planSnapshot,
  credits,
  validityDays,
}: {
  workerId: any;
  paymentId: any;
  planId: any;
  planSnapshot: any;
  credits: number;
  validityDays: number | null;
}) {
  await ensureWorkerFreeCredits(workerId);
  const idempotencyKey = `payment:${String(paymentId)}`;
  const existingTx = await CreditTransaction.findOne({ idempotencyKey });
  if (existingTx) {
    return WorkerCreditBalance.findOne({ worker: workerId });
  }

  const now = new Date();
  const expiresAt =
    validityDays && validityDays > 0
      ? new Date(now.getTime() + validityDays * DAY_MS)
      : null;

  const lot = {
    lotId: `pay-${String(paymentId)}-${randomUUID().slice(0, 6)}`,
    source: "purchase",
    planId,
    planName: planSnapshot?.name || "Credit Pack",
    initialCredits: credits,
    remainingCredits: credits,
    grantedAt: now,
    expiresAt,
    expiredProcessedAt: null,
    paymentId,
  };

  const updated = await WorkerCreditBalance.findOneAndUpdate(
    { worker: workerId },
    {
      $inc: { purchasedCreditsRemaining: credits },
      $push: { creditLots: lot },
    },
    { new: true },
  );

  try {
    await CreditTransaction.create({
      worker: workerId,
      type: "purchase",
      amount: credits,
      bucket: "purchased",
      balanceAfterFree: updated.freeCreditsRemaining,
      balanceAfterPurchased: updated.purchasedCreditsRemaining,
      balanceAfterTotal:
        updated.freeCreditsRemaining + updated.purchasedCreditsRemaining,
      payment: paymentId,
      plan: planId,
      planSnapshot,
      note: `Purchased ${credits} credits (${planSnapshot?.name || "Pack"})`,
      expiresAt,
      idempotencyKey,
    });
  } catch (err: any) {
    if (err?.code !== 11000) throw err;
  }

  return updated;
}

export async function adminAdjustWorkerCredits({
  req,
  admin,
  workerId,
  adjustmentType,
  credits,
  reason,
}: {
  req?: any;
  admin: any;
  workerId: string;
  adjustmentType: "add" | "deduct" | "bonus" | "refund";
  credits: number;
  reason: string;
}) {
  if (!mongoose.isValidObjectId(workerId)) {
    throw new HttpError(400, "Invalid worker ID");
  }
  const amount = Math.floor(Number(credits));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new HttpError(400, "Credits must be a positive integer");
  }
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) {
    throw new HttpError(400, "Reason or admin note is required");
  }

  await ensureWorkerFreeCredits(workerId);
  const now = new Date();
  const before = await expireOverdueLots(workerId, now);
  const prevFree = before?.freeCreditsRemaining ?? 0;
  const prevPurchased = before?.purchasedCreditsRemaining ?? 0;
  const prevTotal = prevFree + prevPurchased;

  let updated;
  let txType: string;
  let txAmount: number;
  let bucket: "free" | "purchased" | "mixed" = "purchased";

  if (adjustmentType === "deduct") {
    if (prevTotal < amount) {
      throw new HttpError(
        400,
        `Cannot deduct ${amount} credits; worker only has ${prevTotal} available credits.`,
      );
    }
    // Deduct from purchased first, then free if needed
    let remainingToDeduct = amount;
    const lots = [...(before.creditLots || [])];
    let deductPurchased = 0;
    let deductFree = 0;

    for (const lot of lots) {
      if (remainingToDeduct <= 0) break;
      if (lot.source !== "free" && isLotActive(lot, now) && lot.remainingCredits > 0) {
        const take = Math.min(lot.remainingCredits, remainingToDeduct);
        lot.remainingCredits -= take;
        remainingToDeduct -= take;
        deductPurchased += take;
      }
    }
    if (remainingToDeduct > 0) {
      for (const lot of lots) {
        if (remainingToDeduct <= 0) break;
        if (lot.source === "free" && lot.remainingCredits > 0) {
          const take = Math.min(lot.remainingCredits, remainingToDeduct);
          lot.remainingCredits -= take;
          remainingToDeduct -= take;
          deductFree += take;
        }
      }
    }

    updated = await WorkerCreditBalance.findOneAndUpdate(
      {
        worker: workerId,
        freeCreditsRemaining: { $gte: deductFree },
        purchasedCreditsRemaining: { $gte: deductPurchased },
      },
      {
        $set: { creditLots: lots },
        $inc: {
          freeCreditsRemaining: -deductFree,
          purchasedCreditsRemaining: -deductPurchased,
        },
      },
      { new: true },
    );
    if (!updated) {
      throw new HttpError(409, "Concurrent balance change; please retry");
    }
    txType = "admin_deduct";
    txAmount = -amount;
    bucket =
      deductFree > 0 && deductPurchased > 0
        ? "mixed"
        : deductFree > 0
          ? "free"
          : "purchased";
  } else {
    const source =
      adjustmentType === "bonus"
        ? "admin_bonus"
        : adjustmentType === "refund"
          ? "refund"
          : "admin_add";
    txType =
      adjustmentType === "bonus"
        ? "admin_bonus"
        : adjustmentType === "refund"
          ? "admin_refund"
          : "admin_add";
    txAmount = amount;
    const lot = {
      lotId: `adm-${randomUUID().slice(0, 10)}`,
      source,
      planId: null,
      planName: `Admin ${adjustmentType}`,
      initialCredits: amount,
      remainingCredits: amount,
      grantedAt: now,
      expiresAt: null,
      expiredProcessedAt: null,
      paymentId: null,
    };
    updated = await WorkerCreditBalance.findOneAndUpdate(
      { worker: workerId },
      {
        $inc: { purchasedCreditsRemaining: amount },
        $push: { creditLots: lot },
      },
      { new: true },
    );
  }

  const newTotal =
    updated.freeCreditsRemaining + updated.purchasedCreditsRemaining;

  await CreditTransaction.create({
    worker: workerId,
    type: txType,
    amount: txAmount,
    bucket,
    balanceAfterFree: updated.freeCreditsRemaining,
    balanceAfterPurchased: updated.purchasedCreditsRemaining,
    balanceAfterTotal: newTotal,
    adminId: admin?._id ?? null,
    note: cleanReason,
  });

  await recordAudit({
    req,
    adminId: admin?._id,
    actorName: admin?.name,
    actorEmail: admin?.email,
    action: `worker_credits.${adjustmentType}`,
    module: "monetization",
    targetType: "Worker",
    targetId: workerId,
    details: {
      adjustmentType,
      creditsChanged: txAmount,
      reason: cleanReason,
    },
    before: {
      freeCreditsRemaining: prevFree,
      purchasedCreditsRemaining: prevPurchased,
      totalCredits: prevTotal,
    },
    after: {
      freeCreditsRemaining: updated.freeCreditsRemaining,
      purchasedCreditsRemaining: updated.purchasedCreditsRemaining,
      totalCredits: newTotal,
    },
  });

  return updated;
}
