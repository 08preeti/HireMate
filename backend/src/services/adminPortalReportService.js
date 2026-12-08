import mongoose from "mongoose";
import Report from "../models/Report.js";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import { ADMIN_PERMISSIONS, hasAdminPermission } from "../constants/adminRoles.js";
import { HttpError } from "../utils/httpError.js";
import {
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
} from "../utils/adminPortalUtils.js";
import { auditFromRequest } from "./adminAuditService.js";
import { reactivateWorker } from "./adminPortalWorkerService.js";
import { reactivateEmployer } from "./adminPortalEmployerService.js";
import { notifyAppealDecision, notifyReportUpdate } from "./notificationService.js";

const REPORT_STATUSES = ["open", "under_review", "resolved", "rejected"];
const PENDING_STATUSES = ["open", "under_review"];

const reportDto = (report) => ({
  id: String(report._id),
  // Reports created before appeals existed have no `type`; they are ordinary reports.
  type: report.type === "appeal" ? "appeal" : "report",
  appeal:
    report.type === "appeal" && report.appeal
      ? {
          accountType: report.appeal.accountType,
          accountId: String(report.appeal.accountId),
          suspendedAt: report.appeal.suspendedAt || null,
          decision: report.appeal.decision || null,
          decidedAt: report.appeal.decidedAt || null,
          decisionNote: report.appeal.decisionNote || "",
        }
      : undefined,
  reference: report.reference,
  category: report.category,
  reporterType: report.reporterType,
  reporterName: report.reporterName || "",
  reporterEmail: report.reporterEmail || "",
  subjectType: report.subjectType,
  subjectId: report.subjectId ? String(report.subjectId) : "",
  subjectLabel: report.subjectLabel || "",
  description: report.description,
  attachments: report.attachments || [],
  status: report.status,
  priority: report.priority,
  assignedTo: report.assignedTo
    ? { name: report.assignedTo.name || report.assignedToName || "", email: report.assignedTo.email || "" }
    : undefined,
  assignedToName: report.assignedTo?.name || report.assignedToName || "",
  resolution: report.resolution || "",
  notes: (report.notes || []).map((note) => ({
    note: note.note,
    authorName: note.authorName,
    createdAt: note.createdAt,
  })),
  timeline: report.timeline || [],
  submittedAt: report.submittedAt,
  resolvedAt: report.resolvedAt || null,
  noteCount: (report.notes || []).length,
});

export async function listReports(rawQuery = {}) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const filter = {};
  if (REPORT_STATUSES.includes(rawQuery.status)) filter.status = rawQuery.status;
  if (["low", "medium", "high", "critical"].includes(rawQuery.priority))
    filter.priority = rawQuery.priority;
  const category = cleanText(rawQuery.category, 80);
  if (category) filter.category = category;
  if (rawQuery.type === "appeal") filter.type = "appeal";
  else if (rawQuery.type === "report") filter.type = { $ne: "appeal" };
  const search = cleanText(rawQuery.search);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { reference: rx },
      { reporterName: rx },
      { reporterEmail: rx },
      { subjectLabel: rx },
      { description: rx },
    ];
  }

  const [rows, total] = await Promise.all([
    Report.find(filter).sort({ submittedAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Report.countDocuments(filter),
  ]);

  return paginated(rows.map(reportDto), total, page, limit);
}

export async function getReportDetail(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Report not found");
  const report = await Report.findById(id).populate("assignedTo", "name email").lean();
  if (!report) throw new HttpError(404, "Report not found");
  return reportDto(report);
}

export async function updateReportStatus(req) {
  const report = await Report.findById(req.params.id);
  if (!report) throw new HttpError(404, "Report not found");

  const status = req.body?.status;
  if (!["under_review", "resolved", "rejected"].includes(status))
    throw new HttpError(400, "Choose a valid report status.");
  if (report.status === "resolved" || report.status === "rejected")
    throw new HttpError(409, "This report is closed and cannot be changed.");

  const note = cleanText(req.body?.note, 2000);
  const resolution = cleanText(req.body?.resolution, 3000);
  if (status === "rejected" && note.length < 5)
    throw new HttpError(400, "Add a short reason before rejecting this report.");
  if (status === "resolved" && resolution.length < 5)
    throw new HttpError(400, "Add a resolution summary before resolving this report.");

  // An appeal must be closed through decideAppeal(): it reactivates the account and tells the user.
  if (report.type === "appeal" && status !== "under_review")
    throw new HttpError(400, "Use the appeal decision (approve or deny) to close an appeal.");

  const previous = report.status;
  report.status = status;
  report.assignedTo = req.admin?._id;
  report.assignedToName = req.admin?.name || "";
  if (status === "resolved") {
    report.resolvedAt = new Date();
    report.resolution = resolution;
  }
  if (resolution) report.resolution = resolution;
  report.timeline.push({
    action: `status:${status}`,
    detail: note || resolution,
    actor: req.admin?.name || "Admin",
    at: new Date(),
  });
  if (note) {
    report.notes.push({
      note,
      authorName: req.admin?.name || "Admin",
      adminId: req.admin?._id,
      createdAt: new Date(),
    });
  }
  await report.save();

  // Let the reporter know (generic text only). Appeals have their own decision notification.
  if (report.type !== "appeal") {
    try {
      await notifyReportUpdate(report, status);
    } catch (err) {
      console.error("[reports] could not notify reporter:", err.message);
    }
  }

  await auditFromRequest(req, {
    action: `report.${status}`,
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: { previousStatus: previous, status, note, resolution },
  });

  return { status: report.status };
}

export async function assignReport(req) {
  const report = await Report.findById(req.params.id);
  if (!report) throw new HttpError(404, "Report not found");
  if (report.status === "resolved" || report.status === "rejected")
    throw new HttpError(409, "This report is closed and cannot be reassigned.");

  const assignToSelf = req.body?.assignToSelf !== false;
  if (!assignToSelf && req.body?.adminId) {
    if (!mongoose.isValidObjectId(req.body.adminId))
      throw new HttpError(400, "Choose a valid administrator.");
    const Admin = (await import("../models/Admin.js")).default;
    const admin = await Admin.findById(req.body.adminId).lean();
    if (!admin) throw new HttpError(404, "Administrator not found");
    report.assignedTo = admin._id;
    report.assignedToName = admin.name;
  } else {
    report.assignedTo = req.admin?._id;
    report.assignedToName = req.admin?.name || "";
  }
  report.timeline.push({
    action: "assigned",
    detail: report.assignedToName,
    actor: req.admin?.name || "Admin",
    at: new Date(),
  });
  await report.save();

  await auditFromRequest(req, {
    action: "report.assigned",
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: { assignedToName: report.assignedToName },
  });

  return { assignedToName: report.assignedToName };
}

export async function addReportNote(req) {
  const report = await Report.findById(req.params.id);
  if (!report) throw new HttpError(404, "Report not found");
  const note = cleanText(req.body?.note, 2000);
  if (note.length < 2) throw new HttpError(400, "Write a short note first.");

  report.notes.push({
    note,
    authorName: req.admin?.name || "Admin",
    adminId: req.admin?._id,
    createdAt: new Date(),
  });
  report.timeline.push({
    action: "note_added",
    detail: note,
    actor: req.admin?.name || "Admin",
    at: new Date(),
  });
  await report.save();

  await auditFromRequest(req, {
    action: "report.note_added",
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
  });

  return report.notes[report.notes.length - 1];
}

/**
 * Decide a suspended user's appeal.
 *  - approve: reactivates the account (needs users.manage on top of reports.manage), closes the
 *    report as "resolved";
 *  - deny: the account stays suspended, closes the report as "rejected".
 * `message` is shown to the user, so it is required for a denial (they deserve a reason).
 */
export async function decideAppeal(req) {
  const report = await Report.findById(req.params.id);
  if (!report || report.type !== "appeal") throw new HttpError(404, "Appeal not found");
  if (!PENDING_STATUSES.includes(report.status))
    throw new HttpError(409, "This appeal has already been decided.");

  const decision = req.body?.decision;
  if (!["approve", "deny"].includes(decision))
    throw new HttpError(400, "Choose to approve or deny the appeal.");
  if (req.body?.confirmation !== true) throw new HttpError(400, "Confirm this action before continuing.");
  const message = cleanText(req.body?.message, 1000);
  if (decision === "deny" && message.length < 5)
    throw new HttpError(400, "Write a short message for the user explaining the decision.");
  if (decision === "approve" && !hasAdminPermission(req.admin, ADMIN_PERMISSIONS.USERS_MANAGE))
    throw new HttpError(403, "Approving an appeal reactivates the account and needs the users.manage permission.");

  const { accountType, accountId } = report.appeal || {};
  const Model = accountType === "employer" ? Employer : Worker;
  const account = accountId ? await Model.findById(accountId).select("status name companyName") : null;
  if (!account) throw new HttpError(404, "The account for this appeal no longer exists.");

  if (decision === "approve" && account.status === "suspended") {
    // Same service the Reactivate button uses (so it writes the usual worker/employer.reactivated audit row).
    const shim = Object.create(req, {
      params: { value: { id: String(account._id) } },
      body: { value: { reason: `Appeal ${report.reference} approved` } },
      auditContext: { value: { viaAppeal: report.reference } },
    });
    await (accountType === "employer" ? reactivateEmployer(shim) : reactivateWorker(shim));
  }

  const approved = decision === "approve";
  const now = new Date();
  report.status = approved ? "resolved" : "rejected";
  report.resolvedAt = now;
  report.resolution = approved
    ? `Appeal approved. Account reactivated.${message ? ` ${message}` : ""}`
    : message;
  report.assignedTo = req.admin?._id;
  report.assignedToName = req.admin?.name || "";
  report.appeal.decision = approved ? "approved" : "denied";
  report.appeal.decidedAt = now;
  report.appeal.decidedBy = req.admin?._id;
  report.appeal.decisionNote = message;
  report.timeline.push({
    action: approved ? "appeal_approved" : "appeal_denied",
    detail: message,
    actor: req.admin?.name || "Admin",
    at: now,
  });
  await report.save();

  await auditFromRequest(req, {
    action: approved ? "appeal.approved" : "appeal.denied",
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: { accountType, accountId: String(accountId), decision: report.appeal.decision, message },
  });

  try {
    await notifyAppealDecision({
      role: accountType,
      recipient: accountId,
      reference: report.reference,
      decision: report.appeal.decision,
      note: message,
    });
  } catch (err) {
    console.error("[appeals] decision notification failed:", err.message);
  }

  return { status: report.status, decision: report.appeal.decision };
}
