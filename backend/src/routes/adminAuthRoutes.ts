import { Router } from "express";
import {
  activity,
  login,
  logout,
  me,
  mfaSetupBegin,
  mfaSetupConfirm,
  refresh,
  regenerateCodes,
  revokeAll,
  revokeOthers,
  revokeSession,
  sessions,
  verifyMfa,
  recover,
} from "../controllers/adminAuthController.js";
import { authenticateAdmin, requireAdminCsrf } from "../middleware/adminAuth.js";
import {
  adminLoginLimiter,
  adminMfaLimiter,
  adminRefreshLimiter,
} from "../middleware/adminRateLimiter.js";

const router = Router();

// ── public (pre-session) ─────────────────────────────────────────────────────
router.post("/login", adminLoginLimiter, login);
router.post("/mfa/verify", adminMfaLimiter, verifyMfa);
// setup/* accept EITHER a challengeToken (first sign-in) OR a session cookie + CSRF token
router.post("/mfa/setup/begin", adminMfaLimiter, mfaSetupBegin);
router.post("/mfa/setup/confirm", adminMfaLimiter, mfaSetupConfirm);
// Super Admin password recovery: needs the operator-issued token (`npm run admin:recover`).
router.post("/recover", adminMfaLimiter, recover);
router.post("/refresh", adminRefreshLimiter, refresh);
router.post("/logout", logout);

// ── authenticated ────────────────────────────────────────────────────────────
router.get("/me", authenticateAdmin, me);
router.get("/sessions", authenticateAdmin, sessions);
router.get("/activity", authenticateAdmin, activity);
router.post("/sessions/revoke-others", authenticateAdmin, requireAdminCsrf, revokeOthers);
router.post("/sessions/revoke-all", authenticateAdmin, requireAdminCsrf, revokeAll);
router.post("/sessions/:id/revoke", authenticateAdmin, requireAdminCsrf, revokeSession);
router.post(
  "/mfa/recovery-codes/regenerate",
  authenticateAdmin,
  requireAdminCsrf,
  adminMfaLimiter,
  regenerateCodes,
);

export default router;
