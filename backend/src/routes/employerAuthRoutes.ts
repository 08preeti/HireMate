import { Router } from "express";
import {
  register,
  login,
  forgotPassword,
  setNewPassword,
  verificationStatus,
  verificationUpload,
  verificationDelete,
  verificationDocument,
  verificationSubmit,
} from "../controllers/employerAuthController.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import {
  authLimiter,
  passwordResetLimiter,
} from "../middleware/rateLimiter.js";
import { ROLES } from "../constants/roles.js";

const router = Router();
const employerOnly = [authenticate, requireRole(ROLES.EMPLOYER)];

router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.post("/forgot-password", passwordResetLimiter, forgotPassword);
router.post("/reset-password", passwordResetLimiter, setNewPassword);

router.get("/verification", ...employerOnly, verificationStatus);
router.post("/verification/documents", ...employerOnly, verificationUpload);
router.get(
  "/verification/documents/:docId",
  ...employerOnly,
  verificationDocument,
);
router.delete(
  "/verification/documents/:docId",
  ...employerOnly,
  verificationDelete,
);
router.post("/verification/submit", ...employerOnly, verificationSubmit);

export default router;
