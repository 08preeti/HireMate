import mongoose from "mongoose";
import Report from "../models/Report.js";
import Strike from "../models/Strike.js";
import Admin from "../models/Admin.js";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import { ADMIN_ACCOUNT_TYPES, ADMIN_PERMISSIONS, hasAdminPermission } from "../constants/adminRoles.js";
import { HttpError } from "../utils/httpError.js";
import {
  CATEGORIES_BY_TARGET,
  REPORTABLE_CATEGORIES,
  REPORT_FLAG_TYPES,
  REVIEW_DEADLINE_HOURS,
  STRIKE_REVIEW_THRESHOLD,
  appealDeadlineFor,
  cleanOutcomeMessage,
  dueAtFor,
  isDelayedDisclosure,
  isDisclosedToSubject,
  isOverdue,
  lifecycleStage,
  priorityForCategory,
  reportDueAt,
  resolveCategory,
  strikeExpiresAt,
  suggestedEnforcementRung,
} from "../utils/reportRules.js";
import {
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
} from "../utils/adminPortalUtils.js";
import { auditFromRequest, recordAudit } from "./adminAuditService.js";
import { reactivateWorker, suspendWorker } from "./adminPortalWorkerService.js";
import { reactivateEmployer, suspendEmployer } from "./adminPortalEmployerService.js";
import { moderateJob } from "./adminPortalJobService.js";
import {
  notifyAdmins,
  notifyAppealDecision,
  notifyModerationAdmins,
  notifyReportSubject,
  notifyReportUpdate,
  notifySuspensionExpired,
} from "./notificationService.js";
import { getModerationReportConfig } from "./reportService.js";
import { reporterStandingForAccount, strikesForAccount } from "./adminAccountReports.js";

const REPORT_STATUSES = ["open", "under_review", "resolved", "rejected"];
const PENDING_STATUSES = ["open", "under_review"];

export const reportDto = (report, deadlineHours = REVIEW_DEADLINE_HOURS) => ({
  id: String(report._id),
  // Reports created before appeals existed have no `type`; they are ordinary reports.
  type: report.type === "appeal" ? "appeal" : "report",
  appeal:
    report.type === "appeal" && report.appeal
      ? {
          kind: report.appeal.kind || "account_suspension",
          accountType: report.appeal.accountType,
          accountId: String(report.appeal.accountId),
          sourceReportId: report.appeal.sourceReportId ? String(report.appeal.sourceReportId) : null,
          sourceReportRef: report.appeal.sourceReportRef || "",
          jobId: report.appeal.jobId ? String(report.appeal.jobId) : null,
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
  attachments: (report.attachments || []).map((a) => ({
    id: a.id || "",
    name: a.name || "Evidence",
    url: a.id ? `/api/admin/portal/reports/${report._id}/evidence/${a.id}` : a.url || "",
  })),
  status: report.status,
  priority: report.priority,
  dueAt: reportDueAt(report, deadlineHours),
  isOverdue: isOverdue(report, new Date(), deadlineHours),
  isEscalated: Boolean(report.escalatedAt && PENDING_STATUSES.includes(report.status)),
  escalatedAt: report.escalatedAt || null,
  escalatedByName: report.escalatedByName || "",
  escalationReason: report.escalationReason || "",
  isDisclosed: isDisclosedToSubject(report),
  reporterOutcomeMessage: report.reporterOutcomeMessage || "",
  subjectOutcomeMessage: report.subjectOutcomeMessage || "",
  outcome: report.outcome || "",
  withdrawnAt: report.withdrawnAt || null,
  reReviewRequestedAt: report.reReviewRequestedAt || null,
  reReviewReason: report.reReviewReason || "",
  subjectReply: report.subjectReply?.text
    ? {
        text: report.subjectReply.text,
        createdAt: report.subjectReply.createdAt,
        updatedAt: report.subjectReply.updatedAt,
        editCount: report.subjectReply.editCount || 0,
      }
    : null,
  subjectJobFixedAt: report.subjectJobFixedAt || null,
  subjectJobFixedNote: report.subjectJobFixedNote || "",
  flags: (report.flags || []).map((f) => ({
    type: f.type,
    at: f.at,
    detail: f.detail || "",
  })),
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

export async function listReports(rawQuery: any = {}) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const { deadlineHours } = await getModerationReportConfig();
  const filter: any = {};
  if (REPORT_STATUSES.includes(rawQuery.status)) filter.status = rawQuery.status;
  if (["low", "medium", "high", "critical"].includes(rawQuery.priority))
    filter.priority = rawQuery.priority;
  const category = cleanText(rawQuery.category, 80);
  if (category) filter.category = category;
  if (rawQuery.flag === "any") {
    filter["flags.0"] = { $exists: true };
  } else if (REPORT_FLAG_TYPES.includes(rawQuery.flag)) {
    filter["flags.type"] = rawQuery.flag;
  }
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
        ...Object.entries(deadlineHours).map(([p, hours]) => ({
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
    Report.aggregate([
      { $match: filter },
      {
        $addFields: {
          _escalatedActive: {
            $cond: [
              {
                $and: [
                  { $in: ["$status", PENDING_STATUSES] },
                  { $ne: [{ $ifNull: ["$escalatedAt", null] }, null] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
      { $sort: { _escalatedActive: -1, escalatedAt: -1, submittedAt: -1, _id: -1 } },
      { $skip: skip },
      { $limit: limit },
    ]),
    Report.countDocuments(filter),
  ]);

  return paginated(rows.map((r) => reportDto(r, deadlineHours)), total, page, limit);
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
        suspendedUntil: w.suspendedUntil || null,
        rating: w.rating || 0,
        completedJobs: w.completedJobs || 0,
        joinedAt: w.createdAt,
        profilePath: `/admin/workers/${w._id}`,
      };
  } else if (account?.type === "employer") {
    const e = await (Employer as any).findById(account.id).lean();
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
        suspendedUntil: e.suspendedUntil || null,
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
    const [history, total, strikes, actionReports] = await Promise.all([
      (Report as any).find(filter)
        .sort({ submittedAt: -1, _id: -1 })
        .limit(5)
        .select("reference status category subjectType subjectLabel submittedAt")
        .lean(),
      Report.countDocuments(filter),
      strikesForAccount(account.type, account.id),
      (Report as any).find(againstAccountFilter(account))
        .sort({ submittedAt: -1 })
        .limit(20)
        .select("reference subjectNotices")
        .lean(),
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
    const pastActions = actionReports
      .flatMap((ar) =>
        (ar.subjectNotices || [])
          .filter((n) => ["warning", "suspended", "job_suspended"].includes(n.kind))
          .map((n) => ({ reportRef: ar.reference, kind: n.kind, at: n.at })),
      )
      .sort((a, b) => (new Date(b.at) as any) - (new Date(a.at) as any))
      .slice(0, 10);
    if (profile.account) {
      profile.account.strikeCount = strikes.activeCount;
      profile.account.strikeReviewFlag = strikes.reviewFlag;
      profile.account.strikes = strikes.items;
      profile.account.pastActions = pastActions;
      profile.account.suggestedRung = suggestedEnforcementRung({
        activeStrikes: strikes.activeCount,
        isJob: report.subjectType === "job",
        jobSuspended: profile.job?.moderationStatus === "suspended",
      });
    }
  }
  return profile;
}

export async function getReportDetail(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Report not found");
  const [report, { deadlineHours }] = await Promise.all([
    (Report as any).findById(id).populate("assignedTo", "name email").lean(),
    getModerationReportConfig(),
  ]);
  if (!report) throw new HttpError(404, "Report not found");
  const dto = reportDto(report, deadlineHours);
  if (report.type === "appeal") return dto;
  try {
    const [subject, reporterStanding] = await Promise.all([
      subjectProfile(report),
      report.reporterId && ["worker", "employer"].includes(report.reporterType)
        ? reporterStandingForAccount(report.reporterType, report.reporterId)
        : null,
    ]);
    return { ...dto, subject, ...(reporterStanding ? { reporterStanding } : {}) };
  } catch (err) {
    console.error("[reports] could not load the reported party:", err.message);
    return dto;
  }
}

export async function updateReportStatus(req) {
  const report = await (Report as any).findById(req.params.id);
  if (!report) throw new HttpError(404, "Report not found");

  const status = req.body?.status;
  if (!["under_review", "resolved", "rejected"].includes(status))
    throw new HttpError(400, "Choose a valid report status.");
  if (report.status === "resolved" || report.status === "rejected")
    throw new HttpError(409, "This report is closed and cannot be changed.");
  if (
    report.reReviewRequestedAt &&
    report.reReviewExcludedAdminId &&
    String(req.admin?._id) === String(report.reReviewExcludedAdminId)
  ) {
    throw new HttpError(403, "A re-review must be handled by a different administrator than the one who dismissed it.");
  }

  const note = cleanText(req.body?.note, 2000);
  const resolution = cleanText(req.body?.resolution, 3000);
  if (status === "rejected" && note.length < 5)
    throw new HttpError(400, "Add a short reason before rejecting this report.");
  if (status === "resolved" && resolution.length < 5)
    throw new HttpError(400, "Add a resolution summary before resolving this report.");

  // An appeal must be closed through decideAppeal(): it reactivates the account and tells the user.
  if (report.type === "appeal" && status !== "under_review")
    throw new HttpError(400, "Use the appeal decision (approve or deny) to close an appeal.");

  const isClosing = report.type !== "appeal" && (status === "resolved" || status === "rejected");
  const tellSubject = isClosing ? isDisclosedToSubject(report) : false;
  let reporterMessage = "";
  let subjectMessage = "";
  if (isClosing) {
    reporterMessage = cleanOutcomeMessage(req.body?.reporterMessage, {
      required: true,
      label: "outcome message for the reporter",
    });
    subjectMessage = cleanOutcomeMessage(req.body?.subjectMessage, {
      required: tellSubject,
      label: "outcome message for the reported person",
    });
  }

  const previous = report.status;
  report.status = status;
  report.assignedTo = req.admin?._id;
  report.assignedToName = req.admin?.name || "";
  if (status === "resolved") {
    report.resolvedAt = new Date();
    report.resolution = resolution;
  }
  // A report decided as resolved or rejected opens its appeal window (appeals themselves have none).
  if (isClosing) {
    const { appealWindowDays } = await getModerationReportConfig();
    report.closedAt = new Date();
    report.appealDeadline = appealDeadlineFor(report.closedAt, appealWindowDays);
    report.closedBy = req.admin?._id;
    report.reporterOutcomeMessage = reporterMessage;
    report.subjectOutcomeMessage = tellSubject ? subjectMessage : "";
  }
  if (resolution) report.resolution = resolution;
  // Safety / harassment reports the reported person was never told about stay undisclosed on
  // close: no outcome notice and no notification (read BEFORE the notice below is added).
  if (isClosing && tellSubject) {
    report.subjectNotices.push({
      kind: "outcome",
      message: subjectMessage,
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

  // Let the reporter know (safe user-facing message only). Appeals have their own decision notification.
  if (report.type !== "appeal") {
    try {
      await notifyReportUpdate(report, status);
      if (isClosing && tellSubject)
        await notifyReportSubject(report, "outcome", await resolveTargetAccount(report), subjectMessage);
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
    details: { previousStatus: previous, status, note, resolution, reporterMessage: reporterMessage || undefined, subjectMessage: subjectMessage || undefined },
  });

  return { status: report.status };
}

export async function assignReport(req) {
  const report = await (Report as any).findById(req.params.id);
  if (!report) throw new HttpError(404, "Report not found");
  if (report.status === "resolved" || report.status === "rejected")
    throw new HttpError(409, "This report is closed and cannot be reassigned.");

  const assignToSelf = req.body?.assignToSelf !== false;
  const targetAdminId = !assignToSelf && req.body?.adminId ? String(req.body.adminId) : String(req.admin?._id || "");
  if (
    report.reReviewRequestedAt &&
    report.reReviewExcludedAdminId &&
    targetAdminId === String(report.reReviewExcludedAdminId)
  ) {
    throw new HttpError(403, "A re-review must be assigned to a different administrator than the one who dismissed it.");
  }
  if (!assignToSelf && req.body?.adminId) {
    if (!mongoose.isValidObjectId(req.body.adminId))
      throw new HttpError(400, "Choose a valid administrator.");
    const Admin: any = (await import("../models/Admin.js")).default;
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
  const report = await (Report as any).findById(req.params.id);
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
  const report = await (Report as any).findById(req.params.id);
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

  const kind = report.appeal?.kind || "account_suspension";
  const { accountType, accountId, sourceReportId, sourceReportRef, jobId } = report.appeal || {};
  const Model: any = accountType === "employer" ? Employer : Worker;
  const account = accountId ? await Model.findById(accountId).select("status name companyName suspendedBy") : null;
  if (!account) throw new HttpError(404, "The account for this appeal no longer exists.");

  let actionAdminId = report.appeal?.actionAdminId ? String(report.appeal.actionAdminId) : "";
  if (!actionAdminId && kind === "account_suspension" && account.suspendedBy) {
    actionAdminId = String(account.suspendedBy);
  }
  if (!actionAdminId && sourceReportId) {
    const src = await (Report as any).findById(sourceReportId).select("subjectNotices closedBy assignedTo").lean();
    const noticeKind = kind === "warning" ? "warning" : kind === "job_suspension" ? "job_suspended" : "suspended";
    const matching = [...(src?.subjectNotices || [])].reverse().find((n) => n.kind === noticeKind);
    if (matching?.actionAdminId) actionAdminId = String(matching.actionAdminId);
  }
  if (actionAdminId && req.admin?._id && String(req.admin._id) === actionAdminId)
    throw new HttpError(403, "An appeal must be decided by a different administrator than the one who took the action.");

  if (decision === "approve") {
    if (kind === "account_suspension" && !hasAdminPermission(req.admin, ADMIN_PERMISSIONS.USERS_MANAGE))
      throw new HttpError(403, "Approving an account suspension appeal reactivates the account and needs the users.manage permission.");
    if (kind === "job_suspension" && !hasAdminPermission(req.admin, ADMIN_PERMISSIONS.JOBS_MANAGE))
      throw new HttpError(403, "Approving a job suspension appeal restores the job and needs the jobs.manage permission.");
  }

  if (decision === "approve" && kind === "account_suspension" && account.status === "suspended") {
    // Same service the Reactivate button uses (so it writes the usual worker/employer.reactivated audit row).
    const shim = Object.create(req, {
      params: { value: { id: String(account._id) } },
      body: { value: { reason: `Appeal ${report.reference} approved` } },
      auditContext: { value: { viaAppeal: report.reference } },
    });
    await (accountType === "employer" ? reactivateEmployer(shim) : reactivateWorker(shim));
  } else if (decision === "approve" && kind === "job_suspension" && jobId) {
    const job = await Job.findById(jobId).select("moderationStatus").lean();
    if (job && job.moderationStatus === "suspended") {
      const shim = Object.create(req, {
        params: { value: { id: String(jobId) } },
        body: { value: { action: "restore", reason: `Appeal ${report.reference} approved`, confirmation: true } },
        auditContext: { value: { viaAppeal: report.reference } },
      });
      await moderateJob(shim);
    }
  } else if (decision === "approve" && kind === "warning" && sourceReportRef) {
    const removed = await (Strike as any).findOneAndUpdate(
      { accountType, accountId, reportRef: sourceReportRef, removedAt: null },
      { $set: { removedAt: new Date(), removedReason: `Appeal ${report.reference} approved`, removedBy: req.admin?._id } },
      { new: true },
    );
    if (removed) {
      await auditFromRequest(req, {
        action: "strike.removed",
        module: "reports",
        targetType: accountType,
        targetId: accountId,
        targetLabel: sourceReportRef,
        details: { strikeId: String(removed._id), viaAppeal: report.reference },
      });
    }
  }

  const approved = decision === "approve";
  const now = new Date();
  report.status = approved ? "resolved" : "rejected";
  report.resolvedAt = now;
  report.resolution = approved
    ? kind === "warning"
      ? `Warning appeal approved. Strike removed.${message ? ` ${message}` : ""}`
      : kind === "job_suspension"
        ? `Job appeal approved. Job restored.${message ? ` ${message}` : ""}`
        : `Appeal approved. Account reactivated.${message ? ` ${message}` : ""}`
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
    details: { kind, accountType, accountId: String(accountId), decision: report.appeal.decision, message },
  });

  try {
    await notifyAppealDecision({
      role: accountType,
      recipient: accountId,
      reference: report.reference,
      decision: report.appeal.decision,
      note: message,
      kind,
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
  const report = await (Report as any).findById(req.params.id);
  if (!report || report.type === "appeal") throw new HttpError(404, "Report not found");
  if (report.status === "resolved" || report.status === "rejected")
    throw new HttpError(409, "This report is closed. Actions can only be taken on open reports.");
  if (
    report.reReviewRequestedAt &&
    report.reReviewExcludedAdminId &&
    String(req.admin?._id) === String(report.reReviewExcludedAdminId)
  ) {
    throw new HttpError(403, "A re-review must be handled by a different administrator than the one who dismissed it.");
  }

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
    notice = { kind: "warning", message, actionAdminId: req.admin?._id };
    notifyText = message;
    timelineDetail = message;
    const now = new Date();
    const strike = await (Strike as any).create({
      accountType: account.type,
      accountId: account.id,
      reportRef: report.reference,
      reportId: report._id,
      issuedBy: req.admin?._id,
      reason: message,
      createdAt: now,
      expiresAt: strikeExpiresAt(now),
    });
    const activeStrikes = await Strike.countDocuments({
      accountType: account.type,
      accountId: account.id,
      removedAt: null,
      expiresAt: { $gt: now },
    });
    if (activeStrikes >= STRIKE_REVIEW_THRESHOLD) {
      try {
        await notifyModerationAdmins({
          type: "account_three_strikes",
          title: `Account reached ${activeStrikes} strikes`,
          message: `${account.type} account ${account.id} now has ${activeStrikes} active strikes in 90 days (latest: ${report.reference}) and needs admin review.`,
          dedupeKey: `account_three_strikes:${account.type}:${account.id}:${strike._id}`,
          meta: { accountType: account.type, accountId: account.id, activeStrikes, reportRef: report.reference },
        });
      } catch (err) {
        console.error("[reports] 3-strike admin alert failed:", err.message);
      }
    }
  } else if (action === "suspend_account") {
    if (!hasAdminPermission(req.admin, ADMIN_PERMISSIONS.USERS_MANAGE))
      throw new HttpError(403, "Suspending an account needs the users.manage permission.");
    if (reason.length < 5) throw new HttpError(400, "Provide a clear reason (at least 5 characters).");
    if (req.body?.confirmation !== true) throw new HttpError(400, "Confirm this action before continuing.");
    const duration = req.body?.duration || "permanent";
    const shim = Object.create(req, {
      params: { value: { id: account.id } },
      body: { value: { reason, confirmation: true, duration } },
      auditContext: { value: { viaReport: report.reference } },
    });
    await (account.type === "employer" ? suspendEmployer(shim) : suspendWorker(shim));
    const durationText = duration === "7d" ? " for 7 days" : duration === "30d" ? " for 30 days" : "";
    notice = {
      kind: "suspended",
      message: `Your account was suspended${durationText} after our team reviewed report ${report.reference}. You can appeal from the account status page.`,
      actionAdminId: req.admin?._id,
    };
    timelineDetail = duration === "permanent" ? reason : `[${duration}] ${reason}`;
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
    notice = {
      kind: "job_suspended",
      message: `Your job${report.subjectLabel ? ` “${report.subjectLabel}”` : ""} was suspended after our team reviewed report ${report.reference}.`,
      actionAdminId: req.admin?._id,
      jobId: report.subjectId,
    };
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

/**
 * Escalate an open report to admins who hold users.manage or jobs.manage (and Super Admin),
 * raising it to the top of the queue. Moderators can escalate critical reports that need suspension.
 */
export async function escalateReport(req) {
  const report = await (Report as any).findById(req.params.id);
  if (!report || report.type === "appeal") throw new HttpError(404, "Report not found");
  if (!PENDING_STATUSES.includes(report.status))
    throw new HttpError(409, "Closed reports cannot be escalated.");

  const reason = cleanText(req.body?.reason, 1000);
  const now = new Date();
  const adminName = req.admin?.name || "Admin";
  report.escalatedAt = now;
  report.escalatedBy = req.admin?._id;
  report.escalatedByName = adminName;
  report.escalationReason = reason;
  report.timeline.push({
    action: "escalated",
    detail: reason,
    actor: adminName,
    at: now,
  });
  await report.save();

  await auditFromRequest(req, {
    action: "report.escalated",
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: { reason: reason || undefined },
  });

  try {
    const seniorAdmins = await (Admin as any).find({
      status: "active",
      $or: [
        { accountType: ADMIN_ACCOUNT_TYPES.SUPER_ADMIN },
        { permissions: { $in: [ADMIN_PERMISSIONS.USERS_MANAGE, ADMIN_PERMISSIONS.JOBS_MANAGE] } },
      ],
    })
      .select("_id")
      .lean();
    await notifyAdmins({
      adminIds: seniorAdmins.map((a) => a._id),
      type: "report_escalated",
      title: `Escalated report ${report.reference}`,
      message: `${adminName} escalated ${report.reference} (${report.category})${reason ? `: ${reason}` : "."}`,
      dedupeKey: `report_escalated:${report.reference}:${now.getTime()}`,
      meta: { reportId: String(report._id), reference: report.reference },
    });
  } catch (err) {
    console.error("[reports] escalation admin notification failed:", err.message);
  }

  return { escalatedAt: report.escalatedAt, escalationReason: report.escalationReason };
}

/**
 * Super Admin only: reopen a closed report with a reason, resetting status to under_review
 * and recalculating its review deadline from now.
 */
export async function reopenReport(req) {
  if (req.admin?.accountType !== ADMIN_ACCOUNT_TYPES.SUPER_ADMIN)
    throw new HttpError(403, "Only the Super Admin can reopen a closed report.");
  const report = await (Report as any).findById(req.params.id);
  if (!report || report.type === "appeal") throw new HttpError(404, "Report not found");
  if (report.status !== "resolved" && report.status !== "rejected")
    throw new HttpError(409, "Only closed reports can be reopened.");

  const reason = cleanText(req.body?.reason, 1000);
  if (reason.length < 5) throw new HttpError(400, "Provide a short reason (at least 5 characters) to reopen.");

  const { deadlineHours } = await getModerationReportConfig();
  const previousStatus = report.status;
  const now = new Date();
  report.status = "under_review";
  report.closedAt = undefined;
  report.appealDeadline = undefined;
  report.resolvedAt = undefined;
  report.closedBy = undefined;
  report.dueAt = dueAtFor(report.priority, now, deadlineHours);
  report.overdueAlertedAt = undefined;
  report.timeline.push({
    action: "reopened",
    detail: reason,
    actor: req.admin?.name || "Super Admin",
    at: now,
  });

  try {
    await report.save();
  } catch (err) {
    if (err?.code === 11000 && Object.keys(err.keyPattern || {}).includes("openKey"))
      throw new HttpError(409, "This reporter already has another open report on the same target.");
    throw err;
  }

  await auditFromRequest(req, {
    action: "report.reopened",
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: { previousStatus, reason, dueAt: report.dueAt },
  });

  return { status: report.status, dueAt: report.dueAt };
}

/**
 * Super Admin only: change a report's category, recalculating priority and dueAt from submittedAt,
 * keeping an audit trail and re-evaluating disclosure.
 */
export async function changeReportCategory(req) {
  if (req.admin?.accountType !== ADMIN_ACCOUNT_TYPES.SUPER_ADMIN)
    throw new HttpError(403, "Only the Super Admin can change a report category.");
  const report = await (Report as any).findById(req.params.id);
  if (!report || report.type === "appeal") throw new HttpError(404, "Report not found");

  const rawCategory = req.body?.category;
  if (typeof rawCategory !== "string" || !rawCategory.trim())
    throw new HttpError(400, "Choose a valid category.");
  let newCategory;
  if (CATEGORIES_BY_TARGET[report.subjectType]) {
    newCategory = resolveCategory(report.subjectType, rawCategory.trim());
  } else if (REPORTABLE_CATEGORIES.includes(rawCategory.trim())) {
    newCategory = rawCategory.trim();
  } else {
    throw new HttpError(400, "Please choose a valid reason for this report.");
  }

  const { defaultPriority, deadlineHours } = await getModerationReportConfig();
  const previousCategory = report.category;
  const previousPriority = report.priority;
  const previousDueAt = report.dueAt || null;
  const wasDisclosed = isDisclosedToSubject(report);

  const newPriority = priorityForCategory(newCategory, defaultPriority);
  const baseTime = report.submittedAt || report.createdAt || new Date();
  const newDueAt = dueAtFor(newPriority, baseTime, deadlineHours);

  report.category = newCategory;
  report.priority = newPriority;
  report.dueAt = newDueAt;
  if (newDueAt.getTime() > Date.now()) report.overdueAlertedAt = undefined;

  const nowDisclosed = isDisclosedToSubject(report);
  report.timeline.push({
    action: "category_changed",
    detail: `${previousCategory} → ${newCategory} (${previousPriority} → ${newPriority})`,
    actor: req.admin?.name || "Super Admin",
    at: new Date(),
  });
  await report.save();

  if (!wasDisclosed && nowDisclosed && PENDING_STATUSES.includes(report.status)) {
    try {
      await notifyReportSubject(report, "received", await resolveTargetAccount(report));
    } catch (err) {
      console.error("[reports] disclosure notification on category change failed:", err.message);
    }
  }

  await auditFromRequest(req, {
    action: "report.category_changed",
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: {
      previousCategory,
      newCategory,
      previousPriority,
      newPriority,
      previousDueAt,
      newDueAt,
      wasDisclosed,
      nowDisclosed,
    },
  });

  return {
    category: report.category,
    priority: report.priority,
    dueAt: report.dueAt,
    isDisclosed: nowDisclosed,
  };
}

/**
 * Purposefully disclose a safety or harassment report to the reported person (e.g. before asking
 * for their side), with a message and audit trail.
 */
export async function discloseReport(req) {
  const report = await (Report as any).findById(req.params.id);
  if (!report || report.type === "appeal") throw new HttpError(404, "Report not found");
  if (!PENDING_STATUSES.includes(report.status))
    throw new HttpError(409, "Closed reports cannot be disclosed.");
  if (!isDelayedDisclosure(report.category) || isDisclosedToSubject(report))
    throw new HttpError(409, "This report is already disclosed to the reported person.");

  const message = cleanOutcomeMessage(req.body?.message, {
    required: true,
    label: "message to the reported person",
  });
  const account = await resolveTargetAccount(report);
  if (!account) throw new HttpError(404, "The reported account no longer exists.");

  const now = new Date();
  const adminName = req.admin?.name || "Admin";
  report.subjectNotices.push({ kind: "disclosure", message, at: now });
  report.timeline.push({ action: "disclosed", detail: message, actor: adminName, at: now });
  if (report.status === "open") report.status = "under_review";
  if (!report.assignedTo) {
    report.assignedTo = req.admin?._id;
    report.assignedToName = adminName;
  }
  await report.save();

  try {
    await notifyReportSubject(report, "disclosure", account, message);
  } catch (err) {
    console.error("[reports] disclosure notification failed:", err.message);
  }

  await auditFromRequest(req, {
    action: "report.disclosed",
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: { category: report.category, message },
  });

  return { isDisclosed: true, status: report.status };
}

/**
 * Admin "ask for their side": sends a message to the reported person inviting their response.
 * Applies disclosure override for safety/harassment reports and moves the report to under_review.
 */
export async function askSubjectSide(req) {
  const report = await (Report as any).findById(req.params.id);
  if (!report || report.type === "appeal") throw new HttpError(404, "Report not found");
  if (!PENDING_STATUSES.includes(report.status))
    throw new HttpError(409, "Cannot ask for a reply on a closed report.");

  const message = cleanOutcomeMessage(req.body?.message, {
    required: true,
    label: "message to the reported person",
  });
  const account = await resolveTargetAccount(report);
  if (!account) throw new HttpError(404, "The reported account no longer exists.");

  const now = new Date();
  const adminName = req.admin?.name || "Admin";
  report.subjectNotices.push({ kind: "ask_side", message, at: now });
  report.timeline.push({ action: "asked_subject_side", detail: message, actor: adminName, at: now });
  if (report.status === "open") report.status = "under_review";
  if (!report.assignedTo) {
    report.assignedTo = req.admin?._id;
    report.assignedToName = adminName;
  }
  await report.save();

  try {
    await notifyReportSubject(report, "ask_side", account, message);
  } catch (err) {
    console.error("[reports] ask_side notification failed:", err.message);
  }

  await auditFromRequest(req, {
    action: "report.asked_side",
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: { message, isDisclosed: true },
  });

  return { isDisclosed: true, status: report.status };
}

export async function getAdminReportEvidence(reportId, evidenceId) {
  if (!mongoose.isValidObjectId(reportId) || typeof evidenceId !== "string" || !evidenceId)
    throw new HttpError(404, "Evidence not found");
  const report = await (Report as any).findById(reportId).select("+evidenceFiles").lean();
  if (!report) throw new HttpError(404, "Evidence not found");
  const file = (report.evidenceFiles || []).find((f) => f.id === evidenceId);
  if (!file) throw new HttpError(404, "Evidence not found");
  return { contentType: file.contentType, data: Buffer.from(file.data.buffer || file.data), name: file.name };
}

/**
 * Scheduled job: atomically restores worker/employer accounts whose temporary suspension
 * (`suspendedUntil`) has expired, logs an audit entry, and notifies the account holder.
 */
export async function processExpiredSuspensions(now = new Date()) {
  let restored = 0;
  for (const [role, Model, labelKey] of [
    ["worker", Worker, "name"],
    ["employer", Employer, "companyName"],
  ]) {
    const candidates = await (Model as any).find({
      status: "suspended",
      suspendedUntil: { $ne: null, $lte: now },
    })
      .select(`_id ${labelKey} suspensionReason suspendedUntil`)
      .lean();
    for (const c of candidates) {
      const updated = await (Model as any).findOneAndUpdate(
        { _id: c._id, status: "suspended", suspendedUntil: { $ne: null, $lte: now } },
        {
          $set: { status: "active", suspensionReason: "" },
          $unset: { suspendedAt: 1, suspendedUntil: 1, suspendedBy: 1 },
        },
        { new: true },
      ).lean();
      if (!updated) continue;
      restored += 1;
      await recordAudit(({
        actorName: "System Scheduler",
        actorEmail: "system@hiremate.local",
        action: `${role}.suspension_expired`,
        module: role === "worker" ? "workers" : "employers",
        targetType: role,
        targetId: updated._id,
        targetLabel: updated[labelKey as any] || "",
        details: { expiredAt: now, previousReason: c.suspensionReason || "", suspendedUntil: c.suspendedUntil },
      } as any));
      try {
        await notifySuspensionExpired({ role, recipient: updated._id });
      } catch (err) {
        console.error("[scheduler] suspension_expired notify failed:", err.message);
      }
    }
  }
  return { restored };
}

/**
 * Scheduled job (every 15 min): finds overdue reports that have not been alerted yet, claims each
 * atomically via overdueAlertedAt so multiple instances never double-notify, and alerts admins.
 */
export async function processOverdueReportAlerts(now = new Date()) {
  const { deadlineHours } = await getModerationReportConfig();
  const candidates = await (Report as any).find({
    type: { $ne: "appeal" },
    status: { $in: PENDING_STATUSES },
    overdueAlertedAt: null,
  })
    .select("reference category priority status dueAt submittedAt createdAt type")
    .lean();

  const overdue = candidates.filter((r) => isOverdue(r, now, deadlineHours));
  if (!overdue.length) return { alerted: 0 };

  const admins = await (Admin as any).find({
    status: "active",
    $or: [
      { accountType: ADMIN_ACCOUNT_TYPES.SUPER_ADMIN },
      { permissions: ADMIN_PERMISSIONS.REPORTS_MANAGE },
    ],
  })
    .select("_id")
    .lean();
  const adminIds = admins.map((a) => a._id);

  let alerted = 0;
  for (const r of overdue) {
    const claimed = await (Report as any).findOneAndUpdate(
      { _id: r._id, overdueAlertedAt: null, status: { $in: PENDING_STATUSES } },
      { $set: { overdueAlertedAt: now } },
      { new: true },
    ).lean();
    if (!claimed) continue;
    alerted += 1;
    if (adminIds.length) {
      await notifyAdmins({
        adminIds,
        type: "report_overdue",
        title: `Overdue report ${claimed.reference}`,
        message: `Report ${claimed.reference} (${claimed.priority} · ${claimed.category}) passed its review deadline.`,
        dedupeKey: `report_overdue:${claimed.reference}`,
        meta: { reportId: String(claimed._id), reference: claimed.reference },
      });
    }
  }
  return { alerted };
}
