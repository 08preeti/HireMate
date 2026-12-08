import { Router } from "express";
import { create, mine, mineDetail } from "../controllers/reportController.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import { reportLimiter } from "../middleware/rateLimiter.js";
import { ROLES } from "../constants/roles.js";

const router = Router();

// Workers (job / employer) and employers (worker / job) file reports here.
// Limiter runs after authenticate so it counts per account, not per IP.
// A reporter's own reports + status updates (declared before any "/:id" style route).
router.get("/mine", authenticate, requireRole(ROLES.WORKER, ROLES.EMPLOYER), mine);
router.get("/mine/:id", authenticate, requireRole(ROLES.WORKER, ROLES.EMPLOYER), mineDetail);

router.post(
  "/",
  authenticate,
  requireRole(ROLES.WORKER, ROLES.EMPLOYER),
  reportLimiter,
  create,
);

export default router;
