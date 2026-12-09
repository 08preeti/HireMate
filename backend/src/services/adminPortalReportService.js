import mongoose from "mongoose";
import Report from "../models/Report.js";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import { ADMIN_PERMISSIONS, hasAdminPermission } from "../constants/adminRoles.js";
import { HttpError } from "../utils/httpError.js";
import {
  REVIEW_DEADLINE_HOURS,
  appealDeadlineFor,
  isDisclosedToSubject,
  isOverdue,
  lifecycleStage,
  reportDueAt,
} from "../utils/reportRules.js";
import {
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
} from "../utils/adminPortalUtils.js";
import { auditFromRequest } from "./adminAuditService.js";
import { reactivateWorker, suspendWorker } from "./adminPortalWorkerService.js";
import { reactivateEmployer, suspendEmployer } from "./adminPortalEmployerService.js";
import { moderateJob } from "./adminPortalJobService.js";
import { notifyAppealDecision, notifyReportSubject, notifyReportUpdate } from "./notificationService.js";

const REPORT_STATUSES = ["open", "under_review", "resolved", "rejected"];
const PENDING_STATUSES = ["open", "under_review"];

export const reportDto = (report) => ({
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
  reporterId: report.reporterId ? String(report.reporterId) : "",
  reporterName: report.reporterName || "",
  reporterEmail: report.reporterEmail || "",
  reporterPhone: report.reporterPhone || "",
  targetAccountType: report.targetAccountType || "",
  targetAccountId: report.targetAccountId ? String(report.targetAccountId) : "",
  subjectType: report.subjectType,
  subjectId: report.subjectId ? String(report.subjectId) : "",
  subjectLabel: report.subjectLabel || "",
  description: report.description,
  attachments: report.attachments || [],
  status: report.status,
  priority: report.priority,
  dueAt: reportDueAt(report),
  isOverdue: isOverdue(report),
  stage: lifecycleStage(report),
  closedAt: report.closedAt || null,
  appealDeadline: report.appealDeadline || null,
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
  const and = [];
  const overdueOnly = rawQuery.overdue === "true" || rawQuery.overdue === true;
  if (overdueOnly) {
    // Still waiting past the deadline. Reports from before deadlines existed have no dueAt, so
    // they are judged from their submitted time and priority.
    const now = Date.now();
    filter.status = { $in: ["open", "under_review"] };
    filter.type = { $ne: "appeal" };
    and.push({
      $or: [
        { dueAt: { $lt: new Date(now) } },
        ...Object.entries(REVIEW_DEADLINE_HOURS).map(([p, hours]) => ({
          dueAt: { $exists: false },
          priority: p,
          submittedAt: { $lt: new Date(now - hours * 3600 * 1000) },
        })),
      ],
    });
  }
  // Overdue never includes appeals (they have their own flow), so the type filter is skipped.
  if (!overdueOnly) {
    if (rawQuery.type === "appeal") filter.type = "appeal";
    else if (rawQuery.type === "report") filter.type = { $ne: "appeal" };
  }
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
  if (and.length) filter.$and = and;

  const [rows, total] = await Promise.all([
    Report.find(filter).sort({ submittedAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Report.countDocuments(filter),
  ]);

  return paginated(rows.map(reportDto), total, page, limit);
}

// ── The reported party: profile + history, and who an action would land on ──────────────────

/** The ACCOUNT a report is about. A job report lands on the job's owner. */
async function resolveTargetAccount(report) {
  if (report.targetAccountType && report.targetAccountId)
    return { type: report.targetAccountType, id: String(report.targetAccountId) };
  if (["worker", "employer"].includes(report.subjectType) && report.subjectId)
    return { type: report.subjectType, id: String(report.subjectId) };
  if (report.subjectType === "job" && report.subjectId) {
    const job = await Job.findById(report.subjectId).select("employer").lean();
    if (job?.employer) return { type: "employer", id: String(job.employer) };
  }
  return null;
}

const againstAccountFilter = (account) => ({
  type: { $ne: "appeal" },
  $or: [
    { targetAccountType: account.type, targetAccountId: account.id },
    { targetAccountId: { $exists: false }, subjectType: account.type, subjectId: account.id },
  ],
});

async function subjectProfile(report) {
  const account = await resolveTargetAccount(report);
  const profile = { kind: report.subjectType, account: null, job: null, history: [], totalOtherReports: 0 };

  if (account?.type === "worker") {
    const w = await Worker.findById(account.id).lean();
    if (w)
      profile.account = {
        type: "worker",
        id: String(w._id),
        name: w.name || "",
        phone: w.phone || "",
        email: w.email || "",
        location: [w.city, w.state].filter(Boolean).join(", ") || w.location || "",
        status: w.status || "active",
        suspensionReason: w.suspensionReason || "",
        suspendedAt: w.suspendedAt || null,
        rating: w.rating || 0,
        completedJobs: w.completedJobs || 0,
        joinedAt: w.createdAt,
        profilePath: `/admin/workers/${w._id}`,
      };
  } else if (account?.type === "employer") {
    const e = await Employer.findById(account.id).lean();
    if (e)
      profile.account = {
        type: "employer",
        id: String(e._id),
        name: e.companyName || "",
        contactName: e.contactName || "",
        phone: e.phone || "",
        email: e.email || "",
        location: [e.city, e.state].filter(Boolean).join(", "),
        status: e.status || "active",
        suspensionReason: e.suspensionReason || "",
        suspendedAt: e.suspendedAt || null,
        verified: Boolean(e.verified),
        rating: e.rating || 0,
        joinedAt: e.createdAt,
        profilePath: `/admin/employers/${e._id}`,
      };
  }

  if (report.subjectType === "job" && mongoose.isValidObjectId(report.subjectId)) {
    const job = await Job.findById(report.subjectId).lean();
    if (job)
      profile.job = {
        id: String(job._id),
        title: job.jobTitle?.en || job.jobTitle?.hi || job.jobTitle?.mr || "",
        moderationStatus: job.moderationStatus || "approved",
        lifecycleStatus: job.status || "active",
        postedAt: job.createdAt,
        profilePath: `/admin/jobs/${job._id}`,
      };
  }

  if (account) {
    const filter = { ...againstAccountFilter(account), _id: { $ne: report._id } };
    const [history, total] = await Promise.all([
      Report.find(filter)
        .sort({ submittedAt: -1, _id: -1 })
        .limit(5)
        .select("reference status category subjectType subjectLabel submittedAt")
        .lean(),
      Report.countDocuments(filter),
    ]);
    profile.totalOtherReports = total;
    profile.history = history.map((h) => ({
      id: String(h._id),
      reference: h.reference,
      status: h.status,
      category: h.category,
      subjectType: h.subjectType,
      subjectLabel: h.subjectLabel || "",
      submittedAt: h.submittedAt,
    }));
  }
  return profile;
}

export async function getReportDetail(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Report not found");
  const report = await Report.findById(id).populate("assignedTo", "name email").lean();
  if (!report) throw new HttpError(404, "Report not found");
  const dto = reportDto(report);
  if (report.type === "appeal") return dto;
  try {
    return { ...dto, subject: await subjectProfile(report) };
  } catch (err) {
    console.error("[reports] could not load the reported party:", err.message);
    return dto;
  }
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
  // A report decided as resolved or rejected opens its appeal window (appeals themselves have none).
  if (report.type !== "appeal" && (status === "resolved" || status === "rejected")) {
    report.closedAt = new Date();
    report.appealDeadline = appealDeadlineFor(report.closedAt);
  }
  if (resolution) report.resolution = resolution;
  // Safety / harassment reports the reported person was never told about stay undisclosed on
  // close: no outcome notice and no notification (read BEFORE the notice below is added).
  const tellSubject = isDisclosedToSubject(report);
  if (report.type !== "appeal" && tellSubject && (status === "resolved" || status === "rejected")) {
    report.subjectNotices.push({
      kind: "outcome",
      message:
        status === "resolved"
          ? "Our team reviewed this report and closed it as resolved."
          : "Our team reviewed this report and closed it with no action against you.",
      at: new Date(),
    });
  }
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
      if (tellSubject && (status === "resolved" || status === "rejected"))
        await notifyReportSubject(report, "outcome", await resolveTargetAccount(report));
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

const REPORT_ACTIONS = ["warn", "suspend_account", "suspend_job"];

/**
 * Admin action on the REPORTED party, taken from a report.
 *  - warn: sends the reported party a warning (needs a message they will read);
 *  - suspend_account: suspends the worker / employer (a job report suspends the job's owner);
 *  - suspend_job: takes the reported job off the platform (moderation "suspend").
 * Suspending needs the same permission as the Workers / Employers / Jobs screens. Closing the
 * report is a separate step ("Update status"), so one report can carry several actions.
 */
export async function actOnReport(req) {
  const report = await Report.findById(req.params.id);
  if (!report || report.type === "appeal") throw new HttpError(404, "Report not found");
  if (report.status === "resolved" || report.status === "rejected")
    throw new HttpError(409, "This report is closed. Actions can only be taken on open reports.");

  const action = req.body?.action;
  if (!REPORT_ACTIONS.includes(action)) throw new HttpError(400, "Choose a valid action.");
  const account = await resolveTargetAccount(report);
  if (!account) throw new HttpError(404, "The reported account no longer exists.");

  const adminName = req.admin?.name || "Admin";
  const message = cleanText(req.body?.message, 1000);
  const reason = cleanText(req.body?.reason, 1000);
  let timelineDetail = "";
  let notice;
  let notifyText = "";

  if (action === "warn") {
    if (message.length < 5) throw new HttpError(400, "Write a short warning the user will read (at least 5 characters).");
    notice = { kind: "warning", message };
    notifyText = message;
    timelineDetail = message;
  } else if (action === "suspend_account") {
    if (!hasAdminPermission(req.admin, ADMIN_PERMISSIONS.USERS_MANAGE))
      throw new HttpError(403, "Suspending an account needs the users.manage permission.");
    if (reason.length < 5) throw new HttpError(400, "Provide a clear reason (at least 5 characters).");
    if (req.body?.confirmation !== true) throw new HttpError(400, "Confirm this action before continuing.");
    const shim = Object.create(req, {
      params: { value: { id: account.id } },
      body: { value: { reason, confirmation: true } },
      auditContext: { value: { viaReport: report.reference } },
    });
    await (account.type === "employer" ? suspendEmployer(shim) : suspendWorker(shim));
    notice = { kind: "suspended", message: `Your account was suspended after our team reviewed report ${report.reference}. You can appeal from the account status page.` };
    timelineDetail = reason;
  } else {
    if (report.subjectType !== "job" || !report.subjectId)
      throw new HttpError(400, "This report is not about a job.");
    if (!hasAdminPermission(req.admin, ADMIN_PERMISSIONS.JOBS_MANAGE))
      throw new HttpError(403, "Suspending a job needs the jobs.manage permission.");
    const shim = Object.create(req, {
      params: { value: { id: String(report.subjectId) } },
      body: { value: { action: "suspend", reason, confirmation: req.body?.confirmation } },
      auditContext: { value: { viaReport: report.reference } },
    });
    await moderateJob(shim);
    notice = { kind: "job_suspended", message: `Your job${report.subjectLabel ? ` “${report.subjectLabel}”` : ""} was suspended after our team reviewed report ${report.reference}.` };
    notifyText = notice.message;
    timelineDetail = reason;
  }

  report.subjectNotices.push({ ...notice, at: new Date() });
  report.timeline.push({ action: `action:${action}`, detail: timelineDetail, actor: adminName, at: new Date() });
  if (!report.assignedTo) {
    report.assignedTo = req.admin?._id;
    report.assignedToName = adminName;
  }
  if (report.status === "open") report.status = "under_review";
  await report.save();

  await auditFromRequest(req, {
    action: `report.action.${action}`,
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: { action, accountType: account.type, accountId: account.id, reason: reason || undefined, message: message || undefined },
  });

  if (notifyText) {
    try {
      await notifyReportSubject(report, "warning", account, notifyText);
    } catch (err) {
      console.error("[reports] could not notify the reported party:", err.message);
    }
  }
  return { action, status: report.status };
}
