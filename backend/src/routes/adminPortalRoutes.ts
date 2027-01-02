import * as wakeWords from "../controllers/wakeWordController.js";
import { Router } from "express";
import {
  authenticateAdmin,
  requireAdminCsrf,
  requireAdminPermission,
  requireSuperAdmin,
} from "../middleware/adminAuth.js";
import { ADMIN_PERMISSIONS } from "../constants/adminRoles.js";
import * as controller from "../controllers/adminPortalController.js";
import { latencySnapshot, prometheusMetrics } from "../middleware/requestLogger.js";
import { circuitBreakerSnapshot } from "../utils/circuitBreaker.js";
import { queueStats } from "../services/jobQueue.js";
import adminMonetizationRoutes from "./adminMonetizationRoutes.js";

const router = Router();

router.use(authenticateAdmin);

const can = (...permissions) => requireAdminPermission(...permissions);
const csrf = requireAdminCsrf;

// ── Sidebar badge counts (any signed-in admin; the service only returns counts they may see) ──
router.get("/badges", controller.badges);

// ── Bulk approve / suspend. The permission depends on the target: jobs vs workers / employers ──
const bulkPermission = (req, res, next) =>
  can(
    req.params.entity === "jobs"
      ? ADMIN_PERMISSIONS.JOBS_MANAGE
      : ADMIN_PERMISSIONS.USERS_MANAGE,
  )(req, res, next);
router.post("/bulk/:entity", bulkPermission, csrf, controller.bulkAction);

// Response times per API route (p50 / p95), circuit breakers, and job queue stats.
router.get("/metrics", can(ADMIN_PERMISSIONS.DASHBOARD_VIEW), async (req, res) => {
  if (req.query.format === "prometheus") {
    return res.type("text/plain; version=0.0.4").send(prometheusMetrics());
  }
  const [routes, queue] = await Promise.all([
    Promise.resolve(latencySnapshot()),
    queueStats().catch(() => ({ pending: 0, processing: 0, completed: 0, failed: 0 })),
  ]);
  return res.json({
    success: true,
    data: routes,
    circuitBreakers: circuitBreakerSnapshot(),
    queue,
  });
});

router.get("/metrics/prometheus", can(ADMIN_PERMISSIONS.DASHBOARD_VIEW), (_req, res) =>
  res.type("text/plain; version=0.0.4").send(prometheusMetrics()),
);

// ── Dashboard / analytics ────────────────────────────────────────────────────
router.get(
  "/dashboard",
  can(ADMIN_PERMISSIONS.DASHBOARD_VIEW),
  controller.dashboard,
);
router.get(
  "/analytics",
  can(ADMIN_PERMISSIONS.ANALYTICS_VIEW),
  controller.analytics,
);
router.get(
  "/analytics/export",
  can(ADMIN_PERMISSIONS.ANALYTICS_VIEW),
  controller.analyticsExport,
);

// ── Workers ──────────────────────────────────────────────────────────────────
router.get(
  "/workers/export",
  can(ADMIN_PERMISSIONS.USERS_VIEW, ADMIN_PERMISSIONS.USERS_EXPORT),
  controller.workersExport,
);
router.get("/workers", can(ADMIN_PERMISSIONS.USERS_VIEW), controller.workers);
router.get(
  "/workers/:id",
  can(ADMIN_PERMISSIONS.USERS_VIEW),
  controller.workerDetail,
);
router.get(
  "/workers/:id/documents/:docId",
  can(ADMIN_PERMISSIONS.USERS_VIEW),
  controller.workerDocument,
);
router.post(
  "/workers/:id/approve",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.workerApprove,
);
router.post(
  "/workers/:id/reject",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.workerReject,
);
router.post(
  "/workers/:id/request-info",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.workerRequestInfo,
);
router.post(
  "/workers/:id/request-reverification",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.workerRequestInfo,
);
router.post(
  "/workers/:id/suspend",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.workerSuspend,
);
router.post(
  "/workers/:id/reactivate",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.workerReactivate,
);

// ── Employers ────────────────────────────────────────────────────────────────
router.get(
  "/employers/export",
  can(ADMIN_PERMISSIONS.USERS_VIEW, ADMIN_PERMISSIONS.USERS_EXPORT),
  controller.employersExport,
);
router.get(
  "/employers",
  can(ADMIN_PERMISSIONS.USERS_VIEW),
  controller.employers,
);
router.get(
  "/employers/:id",
  can(ADMIN_PERMISSIONS.USERS_VIEW),
  controller.employerDetail,
);
router.get(
  "/employers/:id/documents/:docId",
  can(ADMIN_PERMISSIONS.USERS_VIEW),
  controller.employerDocument,
);
router.post(
  "/employers/:id/suspend",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.employerSuspend,
);
router.post(
  "/employers/:id/reactivate",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.employerReactivate,
);
router.post(
  "/employers/:id/approve",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.employerApprove,
);
router.post(
  "/employers/:id/reject",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.employerReject,
);
router.post(
  "/employers/:id/request-info",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.employerRequestInfo,
);
router.post(
  "/employers/:id/request-reverification",
  can(ADMIN_PERMISSIONS.USERS_MANAGE),
  csrf,
  controller.employerRequestInfo,
);

// ── Jobs ─────────────────────────────────────────────────────────────────────
router.get(
  "/jobs/export",
  can(ADMIN_PERMISSIONS.JOBS_VIEW, ADMIN_PERMISSIONS.JOBS_EXPORT),
  controller.jobsExport,
);
router.get("/jobs", can(ADMIN_PERMISSIONS.JOBS_VIEW), controller.jobs);
router.get("/jobs/:id", can(ADMIN_PERMISSIONS.JOBS_VIEW), controller.jobDetail);
router.post(
  "/jobs/:id/moderate",
  can(ADMIN_PERMISSIONS.JOBS_MANAGE),
  csrf,
  controller.jobModerate,
);

// ── Applications ─────────────────────────────────────────────────────────────
router.get(
  "/applications",
  can(ADMIN_PERMISSIONS.APPLICATIONS_VIEW),
  controller.applications,
);
router.get(
  "/applications/:id",
  can(ADMIN_PERMISSIONS.APPLICATIONS_VIEW),
  controller.applicationDetail,
);

// ── Work records (read-only) ─────────────────────────────────────────────────
router.get("/work", can(ADMIN_PERMISSIONS.WORK_VIEW), controller.work);
router.get(
  "/work/:id",
  can(ADMIN_PERMISSIONS.WORK_VIEW),
  controller.workDetail,
);

// ── Reports ──────────────────────────────────────────────────────────────────
router.get(
  "/reports",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  controller.reports,
);
router.get(
  "/reports/:id",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  controller.reportDetail,
);
router.get(
  "/reports/:id/evidence/:evidenceId",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  controller.reportEvidence,
);
router.post(
  "/reports/:id/status",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  csrf,
  controller.reportStatus,
);
router.post(
  "/reports/:id/action",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  csrf,
  controller.reportAction,
);
router.post(
  "/reports/:id/notes",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  csrf,
  controller.reportNote,
);
router.post(
  "/reports/:id/appeal-decision",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  csrf,
  controller.appealDecision,
);
router.post(
  "/reports/:id/assign",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  csrf,
  controller.reportAssign,
);
router.post(
  "/reports/:id/escalate",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  csrf,
  controller.reportEscalate,
);
router.post(
  "/reports/:id/disclose",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  csrf,
  controller.reportDisclose,
);
router.post(
  "/reports/:id/ask-side",
  can(ADMIN_PERMISSIONS.REPORTS_MANAGE),
  csrf,
  controller.reportAskSide,
);
router.post(
  "/reports/:id/reopen",
  requireSuperAdmin,
  csrf,
  controller.reportReopen,
);
router.post(
  "/reports/:id/category",
  requireSuperAdmin,
  csrf,
  controller.reportCategory,
);

// ── Announcements ────────────────────────────────────────────────────────────
router.get(
  "/announcements",
  can(ADMIN_PERMISSIONS.ANNOUNCEMENTS_MANAGE),
  controller.announcements,
);
router.get(
  "/announcements/:id",
  can(ADMIN_PERMISSIONS.ANNOUNCEMENTS_MANAGE),
  controller.announcementDetail,
);
router.post(
  "/announcements",
  can(ADMIN_PERMISSIONS.ANNOUNCEMENTS_MANAGE),
  csrf,
  controller.announcementCreate,
);
router.patch(
  "/announcements/:id",
  can(ADMIN_PERMISSIONS.ANNOUNCEMENTS_MANAGE),
  csrf,
  controller.announcementUpdate,
);
router.post(
  "/announcements/:id/publish",
  can(ADMIN_PERMISSIONS.ANNOUNCEMENTS_MANAGE),
  csrf,
  controller.announcementPublish,
);
router.post(
  "/announcements/:id/schedule",
  can(ADMIN_PERMISSIONS.ANNOUNCEMENTS_MANAGE),
  csrf,
  controller.announcementSchedule,
);
router.post(
  "/announcements/:id/archive",
  can(ADMIN_PERMISSIONS.ANNOUNCEMENTS_MANAGE),
  csrf,
  controller.announcementArchive,
);
router.delete(
  "/announcements/:id",
  can(ADMIN_PERMISSIONS.ANNOUNCEMENTS_MANAGE),
  csrf,
  controller.announcementDelete,
);

// ── Wake words ───────────────────────────────────────────────────────────────
router.get("/wake-ticket", wakeWords.ticket);
router.get(
  "/wake-words",
  can(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  wakeWords.list,
);
router.post(
  "/wake-words",
  can(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  csrf,
  wakeWords.create,
);
router.patch(
  "/wake-words/:id",
  can(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  csrf,
  wakeWords.update,
);
router.delete(
  "/wake-words/:id",
  can(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  csrf,
  wakeWords.remove,
);

// ── Settings ─────────────────────────────────────────────────────────────────
router.get(
  "/settings",
  can(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  controller.settings,
);
router.put(
  "/settings",
  can(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  csrf,
  controller.settingsUpdate,
);
router.put(
  "/settings/categories/:slug/image",
  can(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  csrf,
  controller.categoryImageUpload,
);
router.post(
  "/settings/categories/:slug/image",
  can(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  csrf,
  controller.categoryImageUpload,
);
router.delete(
  "/settings/categories/:slug/image",
  can(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  csrf,
  controller.categoryImageDelete,
);

// ── Audit log ────────────────────────────────────────────────────────────────
router.get(
  "/audit/options",
  can(ADMIN_PERMISSIONS.AUDIT_VIEW),
  controller.auditLogOptions,
);
router.get("/audit", can(ADMIN_PERMISSIONS.AUDIT_VIEW), controller.auditLogs);
router.get(
  "/audit/:id",
  can(ADMIN_PERMISSIONS.AUDIT_VIEW),
  controller.auditLogDetail,
);

// ── JARVIS telemetry ─────────────────────────────────────────────────────────
router.get("/jarvis", can(ADMIN_PERMISSIONS.JARVIS_VIEW), controller.jarvis);

// ── Staff Admin management (Super Admin only, never a grantable permission) ──
router.get("/admins", requireSuperAdmin, controller.admins);
router.get(
  "/admins/permissions",
  requireSuperAdmin,
  controller.adminPermissions,
);
router.post("/admins", requireSuperAdmin, csrf, controller.adminCreate);
router.patch("/admins/:id", requireSuperAdmin, csrf, controller.adminUpdate);
router.post(
  "/admins/:id/toggle",
  requireSuperAdmin,
  csrf,
  controller.adminToggle,
);
router.post(
  "/admins/:id/revoke-sessions",
  requireSuperAdmin,
  csrf,
  controller.adminRevokeSessions,
);
router.post(
  "/admins/:id/reset-password",
  requireSuperAdmin,
  csrf,
  controller.adminResetPassword,
);
router.get("/admins/:id/activity", requireSuperAdmin, controller.adminActivity);

// ── Own account (any authenticated admin) ────────────────────────────────────
router.get("/account", controller.account);
router.patch("/account", csrf, controller.accountUpdate);
router.post("/account/password", csrf, controller.accountPassword);
router.get("/notifications", controller.adminNotifications);
router.post("/notifications/:id/read", csrf, controller.adminNotificationRead);

// ── Monetization, Plans, Subscriptions, Credits, Payments, Refunds ───────────
router.use("/monetization", adminMonetizationRoutes);

export default router;
