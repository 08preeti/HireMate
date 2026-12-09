import { Router } from "express";
import { aboutMe, create, mine, mineDetail } from "../controllers/reportController.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import { reportLimiter } from "../middleware/rateLimiter.js";
import { ROLES } from "../constants/roles.js";

const router = Router();

// Workers (job / employer) and employers (worker / job) file reports here.
// Limiter runs after authenticate so it counts per account, not per IP.
// A reporter's own reports + status updates (declared before any "/:id" style route).
// Reports filed ABOUT the signed-in account (the reporter is never revealed).
router.get("/about-me", authenticate, requireRole(ROLES.WORKER, ROLES.EMPLOYER), aboutMe);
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
