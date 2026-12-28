import { Router } from "express";
import { mine, submit } from "../controllers/appealController.js";
import { authenticateAllowSuspended } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import { perUserLimiter } from "../middleware/rateLimiter.js";
import { ROLES } from "../constants/roles.js";

// The only user API a suspended account may call (besides GET /api/auth/me).
const router = Router();
router.use(authenticateAllowSuspended, requireRole(ROLES.WORKER, ROLES.EMPLOYER));

router.get("/mine", mine);
router.post(
  "/",
  perUserLimiter({ windowMs: 60 * 60 * 1000, max: 5, message: "Too many appeal attempts. Please try again later." }),
  submit,
);

export default router;
