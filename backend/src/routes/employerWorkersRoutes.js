import { Router } from "express";
import { workers } from "../controllers/employerWorkersController.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import { requireVerifiedAccount } from "../middleware/requireVerified.js";
import { ROLES } from "../constants/roles.js";

const router = Router();

router.get("/", authenticate, requireRole(ROLES.EMPLOYER), requireVerifiedAccount, workers);

export default router;
