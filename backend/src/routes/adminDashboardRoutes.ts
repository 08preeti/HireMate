import { Router } from "express";
import { overview, summary } from "../controllers/adminDashboardController.js";
import { authenticateAdmin, requireAdminPermission } from "../middleware/adminAuth.js";
import { ADMIN_PERMISSIONS } from "../constants/adminRoles.js";

const router = Router();

router.get(
  "/summary",
  authenticateAdmin,
  requireAdminPermission(ADMIN_PERMISSIONS.DASHBOARD_VIEW),
  summary,
);

router.get(
  "/overview",
  authenticateAdmin,
  requireAdminPermission(ADMIN_PERMISSIONS.DASHBOARD_VIEW),
  overview,
);

export default router;
