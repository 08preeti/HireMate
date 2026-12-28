import { Router } from "express";
import { detail, list } from "../controllers/adminEmployerController.js";
import { authenticateAdmin, requireAdminPermission } from "../middleware/adminAuth.js";
import { ADMIN_PERMISSIONS } from "../constants/adminRoles.js";

const router = Router();

// Read-only. Suspension and other actions belong to a later task.
router.use(authenticateAdmin, requireAdminPermission(ADMIN_PERMISSIONS.USERS_VIEW));
router.get("/", list);
router.get("/:id", detail);

export default router;
