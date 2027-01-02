import * as service from "../services/adminMonetizationService.js";
import { adminAdjustWorkerCredits } from "../services/workerCreditService.js";
import { adminManageEmployerSubscription } from "../services/employerSubscriptionService.js";
import { processAdminRefund } from "../services/refundService.js";
import { sendError } from "../utils/httpError.js";

export async function overview(_req, res) {
  try {
    res.json({ success: true, data: await service.getMonetizationOverview() });
  } catch (err) {
    sendError(res, err, "Failed to load monetization overview");
  }
}

export async function listWorkerPlans(req, res) {
  try {
    const includeArchived = req.query.includeArchived !== "false";
    res.json({
      success: true,
      items: await service.adminListWorkerPlans(includeArchived),
    });
  } catch (err) {
    sendError(res, err, "Failed to load worker plans");
  }
}

export async function createWorkerPlan(req, res) {
  try {
    const item = await service.adminCreateWorkerPlan(req, req.admin, req.body || {});
    res.status(201).json({ success: true, item });
  } catch (err) {
    sendError(res, err, "Failed to create worker plan");
  }
}

export async function updateWorkerPlan(req, res) {
  try {
    const item = await service.adminUpdateWorkerPlan(
      req,
      req.admin,
      req.params.id,
      req.body || {},
    );
    res.json({ success: true, item });
  } catch (err) {
    sendError(res, err, "Failed to update worker plan");
  }
}

export async function listEmployerPlans(req, res) {
  try {
    const includeArchived = req.query.includeArchived !== "false";
    res.json({
      success: true,
      items: await service.adminListEmployerPlans(includeArchived),
    });
  } catch (err) {
    sendError(res, err, "Failed to load employer plans");
  }
}

export async function createEmployerPlan(req, res) {
  try {
    const item = await service.adminCreateEmployerPlan(req, req.admin, req.body || {});
    res.status(201).json({ success: true, item });
  } catch (err) {
    sendError(res, err, "Failed to create employer plan");
  }
}

export async function updateEmployerPlan(req, res) {
  try {
    const item = await service.adminUpdateEmployerPlan(
      req,
      req.admin,
      req.params.id,
      req.body || {},
    );
    res.json({ success: true, item });
  } catch (err) {
    sendError(res, err, "Failed to update employer plan");
  }
}

export async function listFeaturedPlans(req, res) {
  try {
    const includeArchived = req.query.includeArchived !== "false";
    res.json({
      success: true,
      items: await service.adminListFeaturedPlans(includeArchived),
    });
  } catch (err) {
    sendError(res, err, "Failed to load featured job plans");
  }
}

export async function createFeaturedPlan(req, res) {
  try {
    const item = await service.adminCreateFeaturedPlan(req, req.admin, req.body || {});
    res.status(201).json({ success: true, item });
  } catch (err) {
    sendError(res, err, "Failed to create featured job plan");
  }
}

export async function updateFeaturedPlan(req, res) {
  try {
    const item = await service.adminUpdateFeaturedPlan(
      req,
      req.admin,
      req.params.id,
      req.body || {},
    );
    res.json({ success: true, item });
  } catch (err) {
    sendError(res, err, "Failed to update featured job plan");
  }
}

export async function featuredPurchases(_req, res) {
  try {
    res.json({ success: true, ...(await service.adminListFeaturedPurchases()) });
  } catch (err) {
    sendError(res, err, "Failed to load featured job purchases");
  }
}

export async function searchWorkerCredits(req, res) {
  try {
    res.json({
      success: true,
      ...(await service.adminSearchWorkersCredits(
        String(req.query.q || ""),
        Number(req.query.page || 1),
        Number(req.query.limit || 20),
      )),
    });
  } catch (err) {
    sendError(res, err, "Failed to search worker credits");
  }
}

export async function workerCreditDetail(req, res) {
  try {
    res.json({
      success: true,
      ...(await service.adminGetWorkerCreditDetail(req.params.workerId)),
    });
  } catch (err) {
    sendError(res, err, "Failed to load worker credit details");
  }
}

export async function adjustWorkerCredits(req, res) {
  try {
    const balance = await adminAdjustWorkerCredits({
      req,
      admin: req.admin,
      workerId: req.params.workerId,
      adjustmentType: req.body?.adjustmentType,
      credits: req.body?.credits,
      reason: req.body?.reason,
    });
    res.json({ success: true, balance });
  } catch (err) {
    sendError(res, err, "Failed to adjust worker credits");
  }
}

export async function searchEmployerSubscriptions(req, res) {
  try {
    res.json({
      success: true,
      ...(await service.adminSearchEmployersSubscriptions(
        String(req.query.q || ""),
        Number(req.query.page || 1),
        Number(req.query.limit || 20),
      )),
    });
  } catch (err) {
    sendError(res, err, "Failed to search employer subscriptions");
  }
}

export async function employerSubscriptionDetail(req, res) {
  try {
    res.json({
      success: true,
      ...(await service.adminGetEmployerSubscriptionDetail(req.params.employerId)),
    });
  } catch (err) {
    sendError(res, err, "Failed to load employer subscription details");
  }
}

export async function manageEmployerSubscription(req, res) {
  try {
    const subscription = await adminManageEmployerSubscription({
      req,
      admin: req.admin,
      employerId: req.params.employerId,
      action: req.body?.action,
      planId: req.body?.planId,
      extendDays: req.body?.extendDays,
      reason: req.body?.reason,
    });
    res.json({ success: true, subscription });
  } catch (err) {
    sendError(res, err, "Failed to update employer subscription");
  }
}

export async function listPayments(req, res) {
  try {
    res.json({
      success: true,
      ...(await service.adminListPayments({
        q: req.query.q ? String(req.query.q) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        userType: req.query.userType ? String(req.query.userType) : undefined,
        purpose: req.query.purpose ? String(req.query.purpose) : undefined,
        planId: req.query.planId ? String(req.query.planId) : undefined,
        from: req.query.from ? String(req.query.from) : undefined,
        to: req.query.to ? String(req.query.to) : undefined,
        page: Number(req.query.page || 1),
        limit: Number(req.query.limit || 25),
      })),
    });
  } catch (err) {
    sendError(res, err, "Failed to load payments");
  }
}

export async function listRefunds(req, res) {
  try {
    res.json({
      success: true,
      ...(await service.adminListRefunds(
        Number(req.query.page || 1),
        Number(req.query.limit || 25),
      )),
    });
  } catch (err) {
    sendError(res, err, "Failed to load refunds");
  }
}

export async function createRefund(req, res) {
  try {
    const refund = await processAdminRefund({
      req,
      admin: req.admin,
      paymentId: req.body?.paymentId,
      amount: req.body?.amount,
      reason: req.body?.reason,
    });
    res.status(201).json({ success: true, refund });
  } catch (err) {
    sendError(res, err, "Failed to process refund");
  }
}

export async function analytics(req, res) {
  try {
    res.json({
      success: true,
      data: await service.adminGetMonetizationAnalytics(Number(req.query.days || 30)),
    });
  } catch (err) {
    sendError(res, err, "Failed to load monetization analytics");
  }
}

export async function auditLogs(req, res) {
  try {
    res.json({
      success: true,
      ...(await service.adminListMonetizationAuditLogs(
        Number(req.query.page || 1),
        Number(req.query.limit || 40),
      )),
    });
  } catch (err) {
    sendError(res, err, "Failed to load monetization audit logs");
  }
}
