import { Router } from "express";
import { detail, list } from "../controllers/adminApplicationController.js";
import { authenticateAdmin, requireAdminPermission } from "../middleware/adminAuth.js";
import { ADMIN_PERMISSIONS } from "../constants/adminRoles.js";

const router = Router();

// Read-only. Accepting, rejecting, cancelling or editing applications is NOT available here;
// those remain the worker's and employer's own workflow.
router.use(authenticateAdmin, requireAdminPermission(ADMIN_PERMISSIONS.APPLICATIONS_VIEW));
router.get("/", list);
router.get("/:id", detail);

export default router;
