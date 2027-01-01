import { Router } from "express";
import {
  postJob,
  listJobs,
  getJobById,
  jobPhoto,
  report,
  myJobs,
  myJob,
  editJob,
  closeJob,
  reopenJob,
  fillJob,
  completeJob,
  removeJob,
} from "../controllers/jobController.js";
import {
  authenticate,
  optionalAuthenticate,
} from "../middleware/authenticate.js";
import { requireRole, allowVisitorOr } from "../middleware/requireRole.js";
import { requireVerifiedAccount, requireVerifiedIfAuthenticated } from "../middleware/requireVerified.js";
import { reportLimiter } from "../middleware/rateLimiter.js";
import { idempotency } from "../middleware/idempotency.js";
import { ROLES } from "../constants/roles.js";

const router = Router();
const employerOnly = [authenticate, requireRole(ROLES.EMPLOYER)];
const verifiedEmployer = [...employerOnly, requireVerifiedAccount];

router.post("/", ...verifiedEmployer, idempotency(), postJob);

router.get("/mine", ...employerOnly, myJobs);
router.get("/mine/:id", ...employerOnly, myJob);
router.put("/:id/close", ...verifiedEmployer, closeJob);
router.put("/:id/reopen", ...verifiedEmployer, reopenJob);
router.put("/:id/fill", ...verifiedEmployer, fillJob);
router.put("/:id/complete", ...verifiedEmployer, completeJob);
router.put("/:id", ...verifiedEmployer, editJob);
router.delete("/:id", ...verifiedEmployer, removeJob);

router.post(
  "/report/:id",
  authenticate,
  requireRole(ROLES.WORKER),
  reportLimiter,
  report,
);

router.get("/", optionalAuthenticate, allowVisitorOr(ROLES.WORKER), requireVerifiedIfAuthenticated, listJobs);

router.get("/:id/photos/:index", jobPhoto);
router.get(
  "/:id",
  optionalAuthenticate,
  allowVisitorOr(ROLES.WORKER),
  requireVerifiedIfAuthenticated,
  getJobById,
);

export default router;
