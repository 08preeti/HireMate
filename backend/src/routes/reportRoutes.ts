import { Router } from "express";
import {
  aboutMe,
  addDetails,
  create,
  markFixed,
  mine,
  mineDetail,
  mineEvidence,
  reReview,
  replyAboutMe,
  withdraw,
} from "../controllers/reportController.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import { reportLimiter } from "../middleware/rateLimiter.js";
import { idempotency } from "../middleware/idempotency.js";
import { ROLES } from "../constants/roles.js";

const router = Router();
const userOnly = [authenticate, requireRole(ROLES.WORKER, ROLES.EMPLOYER)];

// Workers (job / employer) and employers (worker / job) file reports here.
// Limiter runs after authenticate so it counts per account, not per IP.
// A reporter's own reports + status updates (declared before any "/:id" style route).
// Reports filed ABOUT the signed-in account (the reporter is never revealed).
router.get("/about-me", ...userOnly, aboutMe);
router.post("/about-me/:id/reply", ...userOnly, replyAboutMe);
router.post("/about-me/:id/fixed", ...userOnly, markFixed);
router.get("/mine", ...userOnly, mine);
router.get("/mine/:id", ...userOnly, mineDetail);
router.get("/mine/:id/evidence/:evidenceId", ...userOnly, mineEvidence);
router.post("/mine/:id/details", ...userOnly, reportLimiter, addDetails);
router.post("/mine/:id/withdraw", ...userOnly, withdraw);
router.post("/mine/:id/re-review", ...userOnly, reReview);

router.post(
  "/",
  ...userOnly,
  reportLimiter,
  idempotency(),
  create,
);

export default router;
