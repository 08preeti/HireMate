import { Router } from "express";
import {
  rate,
  decide,
  employerLive,
  employerList,
  apply,
  respondOffer,
  updateStatus,
  locationConsent,
  withdraw,
  cancel,
  review,
  ratingByName,
  completionRequest,
  completionDecision,
} from "../controllers/applicationController.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import { requireVerifiedAccount } from "../middleware/requireVerified.js";
import { idempotency } from "../middleware/idempotency.js";
import { ROLES } from "../constants/roles.js";

const router = Router();
const employerOnly = [authenticate, requireRole(ROLES.EMPLOYER)];
const verifiedEmployer = [...employerOnly, requireVerifiedAccount];
const workerOnly = [authenticate, requireRole(ROLES.WORKER)];
const verifiedWorker = [...workerOnly, requireVerifiedAccount];

router.post("/rate/:id", ...verifiedEmployer, rate);
router.put("/decision/:id", ...verifiedEmployer, decide);
router.put("/cancel/:id", ...verifiedEmployer, cancel);
router.put("/review/:id", ...verifiedEmployer, review);
router.put("/completion-decision/:id", ...verifiedEmployer, completionDecision);
router.get("/employer/live", ...verifiedEmployer, employerLive);
router.get("/employer", ...employerOnly, employerList);
router.get("/rating/:name", ...employerOnly, ratingByName);

// Worker-only
router.put("/offer/:id", ...verifiedWorker, respondOffer);
router.put("/status/:id", ...verifiedWorker, updateStatus);
router.put("/location-consent/:id", ...verifiedWorker, locationConsent);
router.put("/withdraw/:id", ...verifiedWorker, withdraw);
router.put("/completion-request/:id", ...verifiedWorker, completionRequest);
router.post("/:jobId/apply", ...verifiedWorker, idempotency(), apply);

export default router;
