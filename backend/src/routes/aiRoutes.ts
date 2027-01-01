import { Router } from "express";
import { suggestions, careerTips } from "../controllers/aiController.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import { requireVerifiedAccount } from "../middleware/requireVerified.js";
import { ROLES } from "../constants/roles.js";

import { perUserLimiter } from "../middleware/rateLimiter.js";
const aiLimit = perUserLimiter({
  max: 30,
  message: "Too many AI requests. Please wait a moment.",
});
const router = Router();

router.post(
  "/suggestions",
  authenticate,
  requireRole(ROLES.WORKER),
  requireVerifiedAccount,
  aiLimit,
  suggestions,
);
router.post(
  "/career-tips",
  authenticate,
  requireRole(ROLES.WORKER),
  aiLimit,
  careerTips,
);

export default router;
