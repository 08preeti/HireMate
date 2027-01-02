import { Router } from "express";
import employerAuthRoutes from "./employerAuthRoutes.js";
import employerDashboardRoutes from "./employerDashboardRoutes.js";
import employerWorkersRoutes from "./employerWorkersRoutes.js";
import employerProfileRoutes from "./employerProfileRoutes.js";
import jobRoutes from "./jobRoutes.js";
import applicationRoutes from "./applicationRoutes.js";
import workerRoutes from "./workerRoutes.js";
import aiRoutes from "./aiRoutes.js";
import sessionRoutes from "./sessionRoutes.js";
import notificationRoutes from "./notificationRoutes.js";
import locationRoutes from "./locationRoutes.js";
import translateRoutes from "./translateRoutes.js";
import assistantRoutes from "./assistantRoutes.js";
import appealRoutes from "./appealRoutes.js";
import adminRoutes from "./adminRoutes.js";
import publicRoutes from "./publicRoutes.js";
import reportRoutes from "./reportRoutes.js";
import monetizationRoutes from "./monetizationRoutes.js";
import mongoose from "mongoose";
import { maintenanceGuard } from "../middleware/maintenanceMode.js";
import { pingRedis } from "../config/redis.js";

const router = Router();

router.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

router.get("/health/live", (_req, res) => {
  res.json({ status: "ok", uptime: Math.round(process.uptime()) });
});

router.get("/health/ready", async (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  const redis = await pingRedis();
  const ok = dbReady && (!redis.configured || redis.ok);
  res.status(ok ? 200 : 503).json({
    status: ok ? "ready" : "degraded",
    db: dbReady ? "up" : "down",
    redis: redis.configured ? (redis.ok ? "up" : "down") : "disabled",
  });
});

router.use(maintenanceGuard);

router.use("/employer/dashboard", employerDashboardRoutes);
router.use("/employer/workers", employerWorkersRoutes);
router.use("/employer/profile", employerProfileRoutes);
router.use("/employer", employerAuthRoutes);
router.use("/jobs", jobRoutes);
router.use("/applications", applicationRoutes);
router.use("/workers", workerRoutes);
router.use("/ai", aiRoutes);
router.use("/auth", sessionRoutes);
router.use("/notifications", notificationRoutes);
router.use("/location", locationRoutes);
router.use("/translate", translateRoutes);
router.use("/assistant", assistantRoutes);
router.use("/appeals", appealRoutes);
router.use("/reports", reportRoutes);
router.use("/monetization", monetizationRoutes);

// Public, unauthenticated, read-only platform settings + job categories.
router.use("/public", publicRoutes);

// Super Admin portal — separate namespace, separate auth (see routes/adminRoutes.js).
router.use("/admin", adminRoutes);

export default router;