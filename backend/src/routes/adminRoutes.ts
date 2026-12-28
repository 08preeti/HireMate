import { Router } from "express";
import adminAuthRoutes from "./adminAuthRoutes.js";
import adminDashboardRoutes from "./adminDashboardRoutes.js";
import adminWorkerRoutes from "./adminWorkerRoutes.js";
import adminEmployerRoutes from "./adminEmployerRoutes.js";
import adminJobRoutes from "./adminJobRoutes.js";
import adminApplicationRoutes from "./adminApplicationRoutes.js";
import adminPortalRoutes from "./adminPortalRoutes.js";
import {
  adminNoStore,
  adminRequestGuard,
  requireAdminEnabled,
} from "../middleware/adminAuth.js";

// Everything under /api/admin is a separate namespace with its own guards.
const router = Router();

router.use(requireAdminEnabled, adminNoStore, adminRequestGuard);
router.use("/auth", adminAuthRoutes);
router.use("/dashboard", adminDashboardRoutes);
router.use("/workers", adminWorkerRoutes);
router.use("/employers", adminEmployerRoutes);
router.use("/jobs", adminJobRoutes);
router.use("/applications", adminApplicationRoutes);
router.use("/portal", adminPortalRoutes);

export default router;
