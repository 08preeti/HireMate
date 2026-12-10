import { Router } from "express";
import {
  sendOtp,
  verifyOtp,
  register,
} from "../controllers/workerAuthController.js";
import {
  profile,
  update,
  myJobs,
  jobAlerts,
  accept,
  jobHistory,
  location,
  verificationStatus,
  verificationUpload,
  verificationDelete,
  verificationDocument,
  verificationSubmit,
} from "../controllers/workerController.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import { requireVerifiedAccount } from "../middleware/requireVerified.js";
import { otpLimiter } from "../middleware/rateLimiter.js";
import { ROLES } from "../constants/roles.js";

const router = Router();
const workerOnly = [authenticate, requireRole(ROLES.WORKER)];
const verifiedWorker = [...workerOnly, requireVerifiedAccount];

router.post("/send-otp", otpLimiter, sendOtp);
router.post("/verify-otp", otpLimiter, verifyOtp);
router.post("/register", otpLimiter, register);

router.get("/verification", ...workerOnly, verificationStatus);
router.post("/verification/documents", ...workerOnly, verificationUpload);
router.get("/verification/documents/:docId", ...workerOnly, verificationDocument);
router.delete("/verification/documents/:docId", ...workerOnly, verificationDelete);
router.post("/verification/submit", ...workerOnly, verificationSubmit);

router.get("/profile/:id", ...workerOnly, profile);
router.put("/update/:id", ...workerOnly, update);
router.get("/my-jobs/:phone", ...workerOnly, myJobs);
router.get("/job-alerts", ...verifiedWorker, jobAlerts);
router.post("/accept-job", ...verifiedWorker, accept);
router.get("/job-history/:workerId", ...workerOnly, jobHistory);
router.post("/update-location", ...verifiedWorker, location);

export default router;
