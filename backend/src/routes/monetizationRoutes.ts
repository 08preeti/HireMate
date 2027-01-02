import { Router } from "express";
import * as controller from "../controllers/monetizationController.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import { ROLES } from "../constants/roles.js";

const router = Router();
const workerOnly = [authenticate, requireRole(ROLES.WORKER)];
const employerOnly = [authenticate, requireRole(ROLES.EMPLOYER)];

// Public plan catalog (read-only)
router.get("/worker/plans", controller.getWorkerPlans);
router.get("/employer/plans", controller.getEmployerPlans);
router.get("/featured/plans", controller.getFeaturedPackages);

// Worker credit & purchase endpoints
router.get("/worker/credits", ...workerOnly, controller.getWorkerCredits);
router.post("/worker/orders", ...workerOnly, controller.createWorkerOrder);
router.post("/worker/verify", ...workerOnly, controller.verifyWorkerPayment);
router.post("/worker/payment-status", ...workerOnly, controller.reportWorkerPaymentFailure);

// Employer subscription & featured job endpoints
router.get("/employer/subscription", ...employerOnly, controller.getEmployerSubscription);
router.post("/employer/orders", ...employerOnly, controller.createEmployerOrder);
router.post("/employer/verify", ...employerOnly, controller.verifyEmployerPayment);
router.post("/employer/payment-status", ...employerOnly, controller.reportEmployerPaymentFailure);
router.post("/employer/featured/orders", ...employerOnly, controller.createFeaturedOrder);
router.get("/employer/featured/history", ...employerOnly, controller.getEmployerFeaturedPurchases);

// Razorpay webhook (signature-verified)
router.post("/webhook/razorpay", controller.razorpayWebhook);

export default router;
