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
import { reportLimiter } from "../middleware/rateLimiter.js";
import { ROLES } from "../constants/roles.js";

const router = Router();
const employerOnly = [authenticate, requireRole(ROLES.EMPLOYER)];

router.post("/", ...employerOnly, postJob);

router.get("/mine", ...employerOnly, myJobs);
router.get("/mine/:id", ...employerOnly, myJob);
router.put("/:id/close", ...employerOnly, closeJob);
router.put("/:id/reopen", ...employerOnly, reopenJob);
router.put("/:id/fill", ...employerOnly, fillJob);
router.put("/:id/complete", ...employerOnly, completeJob);
router.put("/:id", ...employerOnly, editJob);
router.delete("/:id", ...employerOnly, removeJob);

router.post(
  "/report/:id",
  authenticate,
  requireRole(ROLES.WORKER),
  reportLimiter,
  report,
);

router.get("/", optionalAuthenticate, allowVisitorOr(ROLES.WORKER), listJobs);

router.get("/:id/photos/:index", jobPhoto);
router.get(
  "/:id",
  optionalAuthenticate,
  allowVisitorOr(ROLES.WORKER),
  getJobById,
);

export default router;
