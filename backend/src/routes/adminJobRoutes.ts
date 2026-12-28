import { Router } from "express";
import { detail, filters, list } from "../controllers/adminJobController.js";
import { authenticateAdmin, requireAdminPermission } from "../middleware/adminAuth.js";
import { ADMIN_PERMISSIONS } from "../constants/adminRoles.js";

const router = Router();

// Read-only. Job moderation belongs to a later task.
router.use(authenticateAdmin, requireAdminPermission(ADMIN_PERMISSIONS.JOBS_VIEW));
router.get("/", list);
router.get("/filters", filters); // must stay above "/:id"
router.get("/:id", detail);

export default router;
