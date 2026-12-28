import { Router } from "express";
import { getProfile, updateProfile } from "../controllers/employerProfileController.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/requireRole.js";
import { ROLES } from "../constants/roles.js";

const router = Router();

router.use(authenticate, requireRole(ROLES.EMPLOYER));
router.get("/", getProfile);
router.put("/", updateProfile);

export default router;