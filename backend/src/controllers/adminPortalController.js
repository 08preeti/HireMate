import { sendError } from "../utils/httpError.js";
import {
  buildAnalyticsExport,
  getAnalytics,
  getDashboardOverview,
} from "../services/adminPortalDashboardService.js";
import {
  getWorkerDetail,
  listWorkers,
  reactivateWorker,
  suspendWorker,
} from "../services/adminPortalWorkerService.js";
import {
  getEmployerDetail,
  listEmployers,
  reactivateEmployer,
  suspendEmployer,
} from "../services/adminPortalEmployerService.js";
import {
  getJobDetail,
  listJobs,
  moderateJob,
} from "../services/adminPortalJobService.js";
import {
  getApplicationDetail,
  getWorkDetail,
  listApplications,
  listWork,
} from "../services/adminPortalApplicationService.js";
import {
  addReportNote,
  assignReport,
  getReportDetail,
  listReports,
  updateReportStatus,
} from "../services/adminPortalReportService.js";
import {
  archiveAnnouncement,
  createAnnouncement,
  deleteAnnouncement,
  getAnnouncementDetail,
  listAnnouncements,
  publishAnnouncement,
  scheduleAnnouncement,
  updateAnnouncement,
} from "../services/adminPortalAnnouncementService.js";
import {
  getSettings,
  updateSettings,
} from "../services/adminPortalSettingsService.js";
import {
  auditOptions,
  getAuditLog,
  listAuditLogs,
} from "../services/adminPortalAuditService.js";
import { getJarvisOverview } from "../services/adminPortalJarvisService.js";
import {
  createStaffAdmin,
  getStaffAdminActivity,
  listAdmins,
  listPermissionCatalogue,
  resetStaffAdminPassword,
  revokeStaffAdminSessions,
  toggleStaffAdmin,
  updateStaffAdmin,
} from "../services/adminPortalAdminService.js";
import {
  changePassword,
  getAccount,
  updateAccount,
} from "../services/adminPortalAccountService.js";
import { parseDateRange } from "../utils/adminPortalUtils.js";
import { recordAdminEvent } from "../services/adminAuditService.js";
import { AUDIT_EVENTS, VIEW_DEDUPE_MS } from "../constants/auditEvents.js";

const listResponse = (result) => ({
  success: true,
  data: result.data,
  pagination: result.pagination,
});

const dataResponse = (data, extra = {}) => ({ success: true, data, ...extra });

export async function dashboard(req, res) {
  try {
    const data = await getDashboardOverview(req.query.days);
    await recordAdminEvent(req, AUDIT_EVENTS.DASHBOARD_VIEWED, {
      targetType: "dashboard",
      details: { days: data.rangeDays },
      dedupeMs: VIEW_DEDUPE_MS.overview,
    });
    res.json(dataResponse(data));
  } catch (err) {
    sendError(res, err, "Could not load the admin dashboard");
  }
}

export async function analytics(req, res) {
  try {
    const range = parseDateRange(
      req.query.from,
      req.query.to,
      Number(req.query.days) || 30,
    );
    if (range.error) {
      return res.status(400).json({ message: range.error });
    }
    const data = await getAnalytics(range.start, range.end);
    await recordAdminEvent(req, AUDIT_EVENTS.ANALYTICS_VIEWED, {
      targetType: "analytics",
      details: { from: range.start, to: range.end },
      dedupeMs: VIEW_DEDUPE_MS.overview,
    });
    res.json(dataResponse(data));
  } catch (err) {
    sendError(res, err, "Could not load analytics");
  }
}

export async function analyticsExport(req, res) {
  try {
    const type = req.query.type;
    if (!["workers", "employers", "jobs", "applications"].includes(type))
      return res.status(400).json({ message: "Choose a valid export type" });
    const range = parseDateRange(req.query.from, req.query.to, 30);
    if (range.error) return res.status(400).json({ message: range.error });
    const { csv, rowCount } = await buildAnalyticsExport({
      type,
      from: range.start,
      to: range.end,
    });
    // Every download is recorded (never deduplicated): who exported what, for which period, how much.
    await recordAdminEvent(req, AUDIT_EVENTS.ANALYTICS_EXPORTED, {
      targetType: "export",
      targetId: type,
      targetLabel: `${type} CSV export`,
      details: {
        exportType: type,
        format: "csv",
        from: range.start,
        to: range.end,
        rows: rowCount,
        bytes: Buffer.byteLength(csv),
      },
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="hiremate-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    res.send(csv);
  } catch (err) {
    sendError(res, err, "Could not export analytics");
  }
}

export async function workers(req, res) {
  try {
    res.json(listResponse(await listWorkers(req.query)));
  } catch (err) {
    sendError(res, err, "Could not load workers");
  }
}

export async function workerDetail(req, res) {
  try {
    const data = await getWorkerDetail(req.params.id);
    await recordAdminEvent(req, AUDIT_EVENTS.WORKER_VIEWED, {
      targetType: "worker",
      targetId: data.id,
      targetLabel: data.fullName,
      dedupeMs: VIEW_DEDUPE_MS.detail,
    });
    res.json(dataResponse(data));
  } catch (err) {
    sendError(res, err, "Could not load the worker");
  }
}

export async function workerSuspend(req, res) {
  try {
    res.json({
      success: true,
      message: "Worker suspended.",
      data: await suspendWorker(req),
    });
  } catch (err) {
    sendError(res, err, "Could not suspend the worker");
  }
}

export async function workerReactivate(req, res) {
  try {
    res.json({
      success: true,
      message: "Worker reactivated.",
      data: await reactivateWorker(req),
    });
  } catch (err) {
    sendError(res, err, "Could not reactivate the worker");
  }
}

export async function employers(req, res) {
  try {
    res.json(listResponse(await listEmployers(req.query)));
  } catch (err) {
    sendError(res, err, "Could not load employers");
  }
}

export async function employerDetail(req, res) {
  try {
    const data = await getEmployerDetail(req.params.id);
    await recordAdminEvent(req, AUDIT_EVENTS.EMPLOYER_VIEWED, {
      targetType: "employer",
      targetId: data.id,
      targetLabel: data.companyName,
      dedupeMs: VIEW_DEDUPE_MS.detail,
    });
    res.json(dataResponse(data));
  } catch (err) {
    sendError(res, err, "Could not load the employer");
  }
}

export async function employerSuspend(req, res) {
  try {
    res.json({
      success: true,
      message: "Employer suspended.",
      data: await suspendEmployer(req),
    });
  } catch (err) {
    sendError(res, err, "Could not suspend the employer");
  }
}

export async function employerReactivate(req, res) {
  try {
    res.json({
      success: true,
      message: "Employer reactivated.",
      data: await reactivateEmployer(req),
    });
  } catch (err) {
    sendError(res, err, "Could not reactivate the employer");
  }
}

export async function jobs(req, res) {
  try {
    res.json(listResponse(await listJobs(req.query)));
  } catch (err) {
    sendError(res, err, "Could not load jobs");
  }
}

export async function jobDetail(req, res) {
  try {
    res.json(dataResponse(await getJobDetail(req.params.id)));
  } catch (err) {
    sendError(res, err, "Could not load the job");
  }
}

export async function jobModerate(req, res) {
  try {
    res.json({
      success: true,
      message: "Job moderation updated.",
      data: await moderateJob(req),
    });
  } catch (err) {
    sendError(res, err, "Could not moderate the job");
  }
}

export async function applications(req, res) {
  try {
    res.json(listResponse(await listApplications(req.query)));
  } catch (err) {
    sendError(res, err, "Could not load applications");
  }
}

export async function applicationDetail(req, res) {
  try {
    const data = await getApplicationDetail(req.params.id);
    await recordAdminEvent(req, AUDIT_EVENTS.APPLICATION_VIEWED, {
      targetType: "application",
      targetId: data.id,
      targetLabel:
        [data.worker?.fullName, data.job?.title].filter(Boolean).join(" — ") ||
        "Application",
      dedupeMs: VIEW_DEDUPE_MS.detail,
    });
    res.json(dataResponse(data));
  } catch (err) {
    sendError(res, err, "Could not load the application");
  }
}

export async function work(req, res) {
  try {
    res.json(listResponse(await listWork(req.query)));
  } catch (err) {
    sendError(res, err, "Could not load work records");
  }
}

export async function workDetail(req, res) {
  try {
    res.json(dataResponse(await getWorkDetail(req.params.id)));
  } catch (err) {
    sendError(res, err, "Could not load the work record");
  }
}

export async function reports(req, res) {
  try {
    res.json(listResponse(await listReports(req.query)));
  } catch (err) {
    sendError(res, err, "Could not load reports");
  }
}

export async function reportDetail(req, res) {
  try {
    res.json(dataResponse(await getReportDetail(req.params.id)));
  } catch (err) {
    sendError(res, err, "Could not load the report");
  }
}

export async function reportStatus(req, res) {
  try {
    res.json({
      success: true,
      message: "Report updated.",
      data: await updateReportStatus(req),
    });
  } catch (err) {
    sendError(res, err, "Could not update the report");
  }
}

export async function reportNote(req, res) {
  try {
    res.json({
      success: true,
      message: "Internal note added.",
      data: await addReportNote(req),
    });
  } catch (err) {
    sendError(res, err, "Could not add the note");
  }
}

export async function reportAssign(req, res) {
  try {
    res.json({
      success: true,
      message: "Report assignment updated.",
      data: await assignReport(req),
    });
  } catch (err) {
    sendError(res, err, "Could not assign the report");
  }
}

export async function announcements(req, res) {
  try {
    res.json(listResponse(await listAnnouncements(req.query)));
  } catch (err) {
    sendError(res, err, "Could not load announcements");
  }
}

export async function announcementDetail(req, res) {
  try {
    res.json(dataResponse(await getAnnouncementDetail(req.params.id)));
  } catch (err) {
    sendError(res, err, "Could not load the announcement");
  }
}

export async function announcementCreate(req, res) {
  try {
    res.status(201).json(dataResponse(await createAnnouncement(req)));
  } catch (err) {
    sendError(res, err, "Could not create the announcement");
  }
}

export async function announcementUpdate(req, res) {
  try {
    res.json(dataResponse(await updateAnnouncement(req)));
  } catch (err) {
    sendError(res, err, "Could not update the announcement");
  }
}

export async function announcementPublish(req, res) {
  try {
    res.json({
      success: true,
      message: "Announcement published.",
      data: await publishAnnouncement(req),
    });
  } catch (err) {
    sendError(res, err, "Could not publish the announcement");
  }
}

export async function announcementSchedule(req, res) {
  try {
    res.json({
      success: true,
      message: "Announcement scheduled.",
      data: await scheduleAnnouncement(req),
    });
  } catch (err) {
    sendError(res, err, "Could not schedule the announcement");
  }
}

export async function announcementArchive(req, res) {
  try {
    res.json({
      success: true,
      message: "Announcement archived.",
      data: await archiveAnnouncement(req),
    });
  } catch (err) {
    sendError(res, err, "Could not archive the announcement");
  }
}

export async function announcementDelete(req, res) {
  try {
    res.json({
      success: true,
      message: "Announcement deleted.",
      data: await deleteAnnouncement(req),
    });
  } catch (err) {
    sendError(res, err, "Could not delete the announcement");
  }
}

export async function settings(req, res) {
  try {
    res.json(dataResponse(await getSettings()));
  } catch (err) {
    sendError(res, err, "Could not load settings");
  }
}

export async function settingsUpdate(req, res) {
  try {
    res.json({
      success: true,
      message: "Settings saved.",
      data: await updateSettings(req),
    });
  } catch (err) {
    sendError(res, err, "Could not save settings");
  }
}

export async function auditLogs(req, res) {
  try {
    const result = await listAuditLogs(req.query);
    const q = req.query;
    await recordAdminEvent(req, AUDIT_EVENTS.AUDIT_VIEWED, {
      targetType: "audit_log",
      // Filters only; the free-text search itself is not copied (it can contain an email or phone number).
      details: {
        filters: {
          module: q.module || undefined,
          action: q.action || undefined,
          type: q.type || undefined,
          adminId: q.adminId || undefined,
          from: q.from || undefined,
          to: q.to || undefined,
          search: q.search ? true : undefined,
        },
      },
      dedupeMs: VIEW_DEDUPE_MS.overview,
    });
    res.json(listResponse(result));
  } catch (err) {
    sendError(res, err, "Could not load audit logs");
  }
}

export async function auditLogDetail(req, res) {
  try {
    const data = await getAuditLog(req.params.id);
    await recordAdminEvent(req, AUDIT_EVENTS.AUDIT_RECORD_VIEWED, {
      targetType: "audit_log",
      targetId: data.id,
      targetLabel: data.action,
      dedupeMs: VIEW_DEDUPE_MS.detail,
    });
    res.json(dataResponse(data));
  } catch (err) {
    sendError(res, err, "Could not load the audit record");
  }
}

export async function auditLogOptions(req, res) {
  try {
    res.json(dataResponse(await auditOptions()));
  } catch (err) {
    sendError(res, err, "Could not load audit filters");
  }
}

export async function jarvis(req, res) {
  try {
    const data = await getJarvisOverview(req.query.days);
    await recordAdminEvent(req, AUDIT_EVENTS.JARVIS_VIEWED, {
      targetType: "jarvis",
      details: {
        days: req.query.days ? Number(req.query.days) || undefined : undefined,
      },
      dedupeMs: VIEW_DEDUPE_MS.overview,
    });
    res.json(dataResponse(data));
  } catch (err) {
    sendError(res, err, "Could not load JARVIS telemetry");
  }
}

export async function admins(req, res) {
  try {
    res.json(listResponse(await listAdmins(req.query)));
  } catch (err) {
    sendError(res, err, "Could not load administrators");
  }
}

export async function adminPermissions(req, res) {
  try {
    res.json(dataResponse(await listPermissionCatalogue()));
  } catch (err) {
    sendError(res, err, "Could not load permissions");
  }
}

export async function adminCreate(req, res) {
  try {
    res.status(201).json({
      success: true,
      message: "Staff Admin created.",
      data: await createStaffAdmin(req),
    });
  } catch (err) {
    sendError(res, err, "Could not create the Staff Admin");
  }
}

export async function adminUpdate(req, res) {
  try {
    res.json({
      success: true,
      message: "Staff Admin updated.",
      data: await updateStaffAdmin(req),
    });
  } catch (err) {
    sendError(res, err, "Could not update the Staff Admin");
  }
}

export async function adminToggle(req, res) {
  try {
    res.json({
      success: true,
      message: "Staff Admin status updated.",
      data: await toggleStaffAdmin(req),
    });
  } catch (err) {
    sendError(res, err, "Could not change the Staff Admin status");
  }
}

export async function adminRevokeSessions(req, res) {
  try {
    res.json({
      success: true,
      message: "All sessions for this Staff Admin were revoked.",
      data: await revokeStaffAdminSessions(req),
    });
  } catch (err) {
    sendError(res, err, "Could not revoke sessions");
  }
}

export async function adminResetPassword(req, res) {
  try {
    res.json({
      success: true,
      message: "Password reset and sessions revoked.",
      data: await resetStaffAdminPassword(req),
    });
  } catch (err) {
    sendError(res, err, "Could not reset the password");
  }
}

export async function adminActivity(req, res) {
  try {
    res.json({ success: true, ...(await getStaffAdminActivity(req)) });
  } catch (err) {
    sendError(res, err, "Could not load administrator activity");
  }
}

export async function account(req, res) {
  try {
    res.json(dataResponse(await getAccount(req)));
  } catch (err) {
    sendError(res, err, "Could not load your account");
  }
}

export async function accountUpdate(req, res) {
  try {
    res.json({
      success: true,
      message: "Account updated.",
      data: await updateAccount(req),
    });
  } catch (err) {
    sendError(res, err, "Could not update your account");
  }
}

export async function accountPassword(req, res) {
  try {
    res.json({
      success: true,
      message: "Password changed. Please sign in again.",
      data: await changePassword(req),
    });
  } catch (err) {
    sendError(res, err, "Could not change your password");
  }
}
