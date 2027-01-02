import { Router } from "express";
import {
  requireAdminCsrf,
  requireAdminPermission,
} from "../middleware/adminAuth.js";
import { ADMIN_PERMISSIONS } from "../constants/adminRoles.js";
import * as controller from "../controllers/adminMonetizationController.js";

const router = Router();
const can = (...p: string[]) => requireAdminPermission(...p);
const csrf = requireAdminCsrf;

router.get("/overview", can(ADMIN_PERMISSIONS.DASHBOARD_VIEW), controller.overview);

// Worker plans
router.get("/worker-plans", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), controller.listWorkerPlans);
router.post("/worker-plans", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), csrf, controller.createWorkerPlan);
router.put("/worker-plans/:id", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), csrf, controller.updateWorkerPlan);

// Employer plans
router.get("/employer-plans", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), controller.listEmployerPlans);
router.post("/employer-plans", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), csrf, controller.createEmployerPlan);
router.put("/employer-plans/:id", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), csrf, controller.updateEmployerPlan);

// Featured job plans & purchases
router.get("/featured-plans", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), controller.listFeaturedPlans);
router.post("/featured-plans", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), csrf, controller.createFeaturedPlan);
router.put("/featured-plans/:id", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), csrf, controller.updateFeaturedPlan);
router.get("/featured-purchases", can(ADMIN_PERMISSIONS.DASHBOARD_VIEW), controller.featuredPurchases);

// Worker credit management
router.get("/workers", can(ADMIN_PERMISSIONS.USERS_VIEW), controller.searchWorkerCredits);
router.get("/workers/:workerId", can(ADMIN_PERMISSIONS.USERS_VIEW), controller.workerCreditDetail);
router.post("/workers/:workerId/adjust", can(ADMIN_PERMISSIONS.USERS_MANAGE), csrf, controller.adjustWorkerCredits);

// Employer subscription management
router.get("/employers", can(ADMIN_PERMISSIONS.USERS_VIEW), controller.searchEmployerSubscriptions);
router.get("/employers/:employerId", can(ADMIN_PERMISSIONS.USERS_VIEW), controller.employerSubscriptionDetail);
router.post("/employers/:employerId/manage", can(ADMIN_PERMISSIONS.USERS_MANAGE), csrf, controller.manageEmployerSubscription);

// Payments, Refunds, Analytics, Audit Logs
router.get("/payments", can(ADMIN_PERMISSIONS.DASHBOARD_VIEW), controller.listPayments);
router.get("/refunds", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), controller.listRefunds);
router.post("/refunds", can(ADMIN_PERMISSIONS.SETTINGS_MANAGE), csrf, controller.createRefund);
router.get("/analytics", can(ADMIN_PERMISSIONS.ANALYTICS_VIEW), controller.analytics);
router.get("/audit-logs", can(ADMIN_PERMISSIONS.AUDIT_VIEW), controller.auditLogs);

export default router;
