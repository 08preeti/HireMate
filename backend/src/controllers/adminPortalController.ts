import { sendError } from "../utils/httpError.js";
import {
  exportAnalyticsCsv,
  getAnalytics,
  getDashboardOverview,
} from "../services/adminPortalDashboardService.js";
import {
  approveWorker,
  getWorkerDetail,
  getWorkerVerificationDocument,
  listWorkers,
  reactivateWorker,
  rejectWorker,
  requestWorkerVerificationInfo,
  suspendWorker,
} from "../services/adminPortalWorkerService.js";
import {
  getEmployerDetail,
  getEmployerVerificationDocument,
  listEmployers,
  reactivateEmployer,
  approveEmployer,
  rejectEmployer,
  requestEmployerVerificationInfo,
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
  actOnReport,
  addReportNote,
  askSubjectSide,
  assignReport,
  changeReportCategory,
  decideAppeal,
  discloseReport,
  escalateReport,
  getAdminReportEvidence,
  getReportDetail,
  listReports,
  reopenReport,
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
  removeCategoryImage,
  upsertCategoryImage,
} from "../services/categoryImages.js";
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
  listRolePresets,
  resetStaffAdminPassword,
  revokeStaffAdminSessions,
  toggleStaffAdmin,
  updateStaffAdmin,
} from "../services/adminPortalAdminService.js";
import {
  listAdminNotifications,
  markAdminNotificationRead,
} from "../services/notificationService.js";
import {
  changePassword,
  getAccount,
  updateAccount,
} from "../services/adminPortalAccountService.js";
import { parseDateRange } from "../utils/adminPortalUtils.js";
import { getBadgeCounts } from "../services/adminPortalBadgeService.js";
import { exportCsv } from "../services/adminPortalExportService.js";
import { runBulkAction } from "../services/adminPortalBulkService.js";
import { AUDIT_EVENTS } from "../constants/auditEvents.js";
import { auditReadOrExport } from "../services/adminAuditService.js";

const listResponse = (result) => ({
  success: true,
  data: result.data,
  pagination: result.pagination,
});

const dataResponse = (data, extra = {}) => ({ success: true, data, ...extra });

export async function dashboard(req, res) {
  try {
    const data = await getDashboardOverview(req.query.days);
    await auditReadOrExport(req, AUDIT_EVENTS.DASHBOARD_VIEWED);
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
    await auditReadOrExport(req, AUDIT_EVENTS.ANALYTICS_VIEWED);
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
    const csv = await exportAnalyticsCsv({
      type,
      from: range.start,
      to: range.end,
    });
    await auditReadOrExport(
      req,
      AUDIT_EVENTS.ANALYTICS_EXPORTED,
      {
        exportType: type,
        format: "csv",
        rows: csv.split("\r\n").length - 1,
        bytes: Buffer.byteLength(csv),
        from: range.start.toISOString(),
        to: range.end.toISOString(),
      },
    );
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
    await auditReadOrExport(req, AUDIT_EVENTS.WORKER_VIEWED, {}, {
      targetType: "worker",
      targetId: req.params.id,
      targetLabel: data.fullName,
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

export async function workerApprove(req, res) {
  try {
    res.json({
      success: true,
      message: "Worker verified and approved.",
      data: await approveWorker(req),
    });
  } catch (err) {
    sendError(res, err, "Could not approve the worker");
  }
}

export async function workerReject(req, res) {
  try {
    res.json({
      success: true,
      message: "Worker verification rejected.",
      data: await rejectWorker(req),
    });
  } catch (err) {
    sendError(res, err, "Could not reject the worker");
  }
}

export async function workerRequestInfo(req, res) {
  try {
    res.json({
      success: true,
      message: "Verification feedback sent to worker.",
      data: await requestWorkerVerificationInfo(req),
    });
  } catch (err) {
    sendError(res, err, "Could not request verification information");
  }
}

export async function workerDocument(req, res) {
  try {
    const doc = await getWorkerVerificationDocument(req);
    res.set({
      "Content-Type": doc.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="${doc.filename}"`,
    });
    res.send(doc.data);
  } catch (err) {
    sendError(res, err, "Document not found");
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
    await auditReadOrExport(req, AUDIT_EVENTS.EMPLOYER_VIEWED, {}, {
      targetType: "employer",
      targetId: req.params.id,
      targetLabel: data.companyName,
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

export async function employerApprove(req, res) {
  try {
    res.json({
      success: true,
      message: "Employer approved.",
      data: await approveEmployer(req),
    });
  } catch (err) {
    sendError(res, err, "Could not approve the employer");
  }
}

export async function employerReject(req, res) {
  try {
    res.json({
      success: true,
      message: "Employer rejected.",
      data: await rejectEmployer(req),
    });
  } catch (err) {
    sendError(res, err, "Could not reject the employer");
  }
}

export async function employerRequestInfo(req, res) {
  try {
    res.json({
      success: true,
      message: "Verification feedback sent to employer.",
      data: await requestEmployerVerificationInfo(req),
    });
  } catch (err) {
    sendError(res, err, "Could not request verification information");
  }
}

export async function employerDocument(req, res) {
  try {
    const doc = await getEmployerVerificationDocument(req);
    res.set({
      "Content-Type": doc.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="${doc.filename}"`,
    });
    res.send(doc.data);
  } catch (err) {
    sendError(res, err, "Document not found");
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
    await auditReadOrExport(req, AUDIT_EVENTS.APPLICATION_VIEWED, {}, {
      targetType: "application",
      targetId: req.params.id,
      targetLabel: data.worker?.fullName || "",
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

export async function categoryImageUpload(req, res) {
  try {
    res.json({
      success: true,
      message: "Category image saved.",
      data: await upsertCategoryImage(req),
    });
  } catch (err) {
    sendError(res, err, "Could not save category image");
  }
}

export async function categoryImageDelete(req, res) {
  try {
    res.json({
      success: true,
      message: "Category image removed.",
      data: await removeCategoryImage(req),
    });
  } catch (err) {
    sendError(res, err, "Could not remove category image");
  }
}

export async function auditLogs(req, res) {
  try {
    const data = await listAuditLogs(req.query);
    await auditReadOrExport(req, AUDIT_EVENTS.AUDIT_VIEWED, {
      filters: {
        module: req.query.module ? String(req.query.module).slice(0, 80) : "",
        action: req.query.action ? String(req.query.action).slice(0, 120) : "",
        type: req.query.type ? String(req.query.type).slice(0, 20) : "",
        search: Boolean(req.query.search),
      },
    });
    res.json(listResponse(data));
  } catch (err) {
    sendError(res, err, "Could not load audit logs");
  }
}

export async function auditLogDetail(req, res) {
  try {
    const data = await getAuditLog(req.params.id);
    await auditReadOrExport(req, AUDIT_EVENTS.AUDIT_RECORD_VIEWED, {}, {
      targetType: "audit",
      targetId: req.params.id,
      targetLabel: data.action,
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
    await auditReadOrExport(req, AUDIT_EVENTS.JARVIS_VIEWED);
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
    res.json({
      success: true,
      data: await listPermissionCatalogue(),
      presets: listRolePresets(),
    });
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

// ── Part 8: admin extras ─────────────────────────────────────────────────────

export async function badges(req, res) {
  try {
    res.json(dataResponse(await getBadgeCounts(req.admin)));
  } catch (err) {
    sendError(res, err, "Could not load the pending counts");
  }
}

const csvExporter = (entity) => async (req, res) => {
  try {
    const { csv, filename, rowCount } = await exportCsv(req, entity);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("X-Row-Count", String(rowCount));
    res.send(csv);
  } catch (err) {
    sendError(res, err, `Could not export ${entity}`);
  }
};

export const workersExport = csvExporter("workers");
export const employersExport = csvExporter("employers");
export const jobsExport = csvExporter("jobs");

export async function bulkAction(req, res) {
  try {
    const summary = await runBulkAction(req);
    res.json({
      success: true,
      message:
        summary.failed === 0
          ? `${summary.succeeded} item(s) updated.`
          : `${summary.succeeded} updated, ${summary.failed} could not be changed.`,
      data: summary,
    });
  } catch (err) {
    sendError(res, err, "Could not run the bulk action");
  }
}

export async function appealDecision(req, res) {
  try {
    res.json({
      success: true,
      message: "Appeal decided. The user was notified.",
      data: await decideAppeal(req),
    });
  } catch (err) {
    sendError(res, err, "Could not decide the appeal");
  }
}

export async function reportAction(req, res) {
  try {
    res.json({
      success: true,
      message: "Action recorded.",
      data: await actOnReport(req),
    });
  } catch (err) {
    sendError(res, err, "Could not complete the action");
  }
}

export async function reportEscalate(req, res) {
  try {
    res.json({
      success: true,
      message: "Report escalated.",
      data: await escalateReport(req),
    });
  } catch (err) {
    sendError(res, err, "Could not escalate the report");
  }
}

export async function reportReopen(req, res) {
  try {
    res.json({
      success: true,
      message: "Report reopened.",
      data: await reopenReport(req),
    });
  } catch (err) {
    sendError(res, err, "Could not reopen the report");
  }
}

export async function reportCategory(req, res) {
  try {
    res.json({
      success: true,
      message: "Report category updated.",
      data: await changeReportCategory(req),
    });
  } catch (err) {
    sendError(res, err, "Could not change the report category");
  }
}

export async function reportDisclose(req, res) {
  try {
    res.json({
      success: true,
      message: "Report disclosed to the reported person.",
      data: await discloseReport(req),
    });
  } catch (err) {
    sendError(res, err, "Could not disclose the report");
  }
}

export async function reportAskSide(req, res) {
  try {
    res.json({
      success: true,
      message: "Message sent to the reported person.",
      data: await askSubjectSide(req),
    });
  } catch (err) {
    sendError(res, err, "Could not send message to the reported person");
  }
}

export async function reportEvidence(req, res) {
  try {
    const file = await getAdminReportEvidence(
      req.params.id,
      req.params.evidenceId,
    );
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", `inline; filename="${file.name}"`);
    res.type(file.contentType).send(file.data);
  } catch (err) {
    sendError(res, err, "Could not load evidence");
  }
}

export async function adminNotifications(req, res) {
  try {
    res.json(
      dataResponse(await listAdminNotifications(req.admin._id, req.query)),
    );
  } catch (err) {
    sendError(res, err, "Could not load notifications");
  }
}

export async function adminNotificationRead(req, res) {
  try {
    res.json(
      dataResponse(
        await markAdminNotificationRead(req.admin._id, req.params.id),
      ),
    );
  } catch (err) {
    sendError(res, err, "Could not mark notification as read");
  }
}
