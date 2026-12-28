import mongoose from "mongoose";
import Report, { REPORT_PRIORITIES, openReportKey } from "../models/Report.js";
import Setting from "../models/Setting.js";
import Job from "../models/Job.js";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import { ROLES } from "../constants/roles.js";
import Admin from "../models/Admin.js";
import { ADMIN_ACCOUNT_TYPES, ADMIN_PERMISSIONS } from "../constants/adminRoles.js";
import { notifyModerationAdmins, notifyReportSubject } from "./notificationService.js";
import { MAX_REPORT_EVIDENCE, parseEvidenceInput } from "./reportEvidence.js";
import { HttpError } from "../utils/httpError.js";
import {
  APPEAL_WINDOW_DAYS,
  MAX_APPEAL_WINDOW_DAYS,
  MAX_REPORTS_PER_DAY,
  MIN_APPEAL_WINDOW_DAYS,
  REPORT_DETAILS_MAX,
  REPORT_DETAILS_MIN,
  RETALIATION_WINDOW_DAYS,
  REVIEW_DEADLINE_HOURS,
  SERIAL_REPORTER_DISMISSED_PCT,
  SERIAL_REPORTER_MIN_REPORTS,
  SERIAL_REPORTER_WINDOW_DAYS,
  SUBJECT_REPLY_MAX,
  SUBJECT_REPLY_MIN,
  assertTargetAllowed,
  DELAYED_DISCLOSURE_CATEGORIES,
  canEditSubjectReply,
  cleanBoundedText,
  cleanReason,
  dueAtFor,
  evaluateSerialReporter,
  isDelayedDisclosure,
  isDisclosedToSubject,
  normalizeDeadlineHours,
  priorityForCategory,
  referenceFor,
  resolveCategory,
} from "../utils/reportRules.js";

export { MAX_REPORTS_PER_DAY, REPORT_DETAILS_MAX, SUBJECT_REPLY_MAX };

const DAY_MS = 24 * 60 * 60 * 1000;
const text = (field) => field?.en || field?.hi || field?.mr || "";

export async function getModerationReportConfig() {
  try {
    const setting = await (Setting as any).findOne({ key: "platform" })
      .select(
        "moderation.defaultReportPriority moderation.reportDeadlineHours moderation.appealWindowDays moderation.serialReporterMinReports moderation.serialReporterDismissedPct",
      )
      .lean();
    const priority = setting?.moderation?.defaultReportPriority;
    const rawDays = Number(setting?.moderation?.appealWindowDays);
    const appealWindowDays =
      Number.isInteger(rawDays) && rawDays >= MIN_APPEAL_WINDOW_DAYS && rawDays <= MAX_APPEAL_WINDOW_DAYS
        ? rawDays
        : APPEAL_WINDOW_DAYS;
    const rawMin = Number(setting?.moderation?.serialReporterMinReports);
    const serialReporterMinReports =
      Number.isInteger(rawMin) && rawMin >= 1 && rawMin <= 100 ? rawMin : SERIAL_REPORTER_MIN_REPORTS;
    const rawPct = Number(setting?.moderation?.serialReporterDismissedPct);
    const serialReporterDismissedPct =
      Number.isInteger(rawPct) && rawPct >= 1 && rawPct <= 100 ? rawPct : SERIAL_REPORTER_DISMISSED_PCT;
    return {
      defaultPriority: REPORT_PRIORITIES.includes(priority) ? priority : "medium",
      deadlineHours: normalizeDeadlineHours(setting?.moderation?.reportDeadlineHours),
      appealWindowDays,
      serialReporterMinReports,
      serialReporterDismissedPct,
    };
  } catch {
    return {
      defaultPriority: "medium",
      deadlineHours: { ...REVIEW_DEADLINE_HOURS },
      appealWindowDays: APPEAL_WINDOW_DAYS,
      serialReporterMinReports: SERIAL_REPORTER_MIN_REPORTS,
      serialReporterDismissedPct: SERIAL_REPORTER_DISMISSED_PCT,
    };
  }
}

export async function computeReporterStats(reporterType, reporterId, config) {
  const cfg = config || (await getModerationReportConfig());
  const cutoff = new Date(Date.now() - SERIAL_REPORTER_WINDOW_DAYS * DAY_MS);
  const scope = {
    type: { $ne: "appeal" },
    reporterType,
    reporterId,
    submittedAt: { $gte: cutoff },
  };
  const [total90d, dismissed90d] = await Promise.all([
    Report.countDocuments(scope),
    Report.countDocuments({
      ...scope,
      status: "rejected",
      $or: [{ withdrawnAt: null }, { withdrawnAt: { $exists: false } }],
    }),
  ]);
  return evaluateSerialReporter({
    total90d,
    dismissed90d,
    minReports: cfg.serialReporterMinReports,
    dismissedPctThreshold: cfg.serialReporterDismissedPct,
  });
}

export async function defaultReportPriority() {
  return (await getModerationReportConfig()).defaultPriority;
}

async function loadReporter({ id, role }) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(401, "Invalid account");
  if (role === ROLES.EMPLOYER) {
    const e = await (Employer as any).findById(id)
      .select("companyName contactName email phone")
      .lean();
    if (!e) throw new HttpError(401, "Account not found");
    return {
      name: e.companyName || e.contactName || "",
      email: e.email || "",
      phone: e.phone || "",
    };
  }
  const w = await Worker.findById(id).select("name email phone").lean();
  if (!w) throw new HttpError(401, "Account not found");
  return { name: w.name || "", email: w.email || "", phone: w.phone || "" };
}

async function loadTarget(reporter, targetType, targetId) {
  if (!mongoose.isValidObjectId(targetId))
    throw new HttpError(404, `${cap(targetType)} not found`);

  if (targetType === "job") {
    const job = await Job.findById(targetId).select("jobTitle employer").lean();
    if (!job) throw new HttpError(404, "Job not found");
    if (
      reporter.role === ROLES.EMPLOYER &&
      String(job.employer) === String(reporter.id)
    )
      throw new HttpError(400, "You cannot report your own job.");
    return {
      id: job._id,
      label: text(job.jobTitle) || "Job",
      category: "job_content",
      // A job report affects the employer who owns the job.
      owner: job.employer ? { type: ROLES.EMPLOYER, id: job.employer } : null,
    };
  }
  if (targetType === "worker") {
    const w = await Worker.findById(targetId).select("name").lean();
    if (!w) throw new HttpError(404, "Worker not found");
    return {
      id: w._id,
      label: w.name || "Worker",
      category: "other",
      owner: { type: ROLES.WORKER, id: w._id },
    };
  }
  const e = await (Employer as any).findById(targetId)
    .select("companyName contactName")
    .lean();
  if (!e) throw new HttpError(404, "Employer not found");
  if (reporter.role === ROLES.EMPLOYER && String(e._id) === String(reporter.id))
    throw new HttpError(400, "You cannot report yourself.");
  return {
    id: e._id,
    label: e.companyName || e.contactName || "Employer",
    category: "other",
    owner: { type: ROLES.EMPLOYER, id: e._id },
  };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const isDuplicateKey = (err, field) =>
  err?.code === 11000 && Object.keys(err.keyPattern || {}).includes(field);

const duplicateError = () =>
  new HttpError(
    409,
    "You have already reported this and it is still being reviewed.",
  );

/**
 * Creates a Report from a signed-in worker or employer.
 * The reply only confirms the reporter's own submission and never includes identity
 * details. The reported party (the person, or a job's owner) IS told a report exists, but
 * never who filed it.
 */
export async function createReport({
  reporter,
  targetType,
  targetId,
  reason,
  category,
  attachments: rawAttachments,
}) {
  assertTargetAllowed(reporter?.role, targetType);
  const description = cleanReason(reason);
  // 400 for an unknown, internal ("appeal") or wrong-for-this-target category; undefined if none was sent.
  const requestedCategory = resolveCategory(targetType, category);
  const evidenceFiles = parseEvidenceInput(rawAttachments, { existingCount: 0 });

  const [who, target] = await Promise.all([
    loadReporter(reporter),
    loadTarget(reporter, targetType, targetId),
  ]);

  // A worker cannot be reporting themselves (workers never target workers),
  // but guard the id match anyway in case rules change.
  if (targetType === reporter.role && String(target.id) === String(reporter.id))
    throw new HttpError(400, "You cannot report yourself.");

  const subjectType = targetType;
  const key = openReportKey({
    reporterType: reporter.role,
    reporterId: String(reporter.id),
    subjectType,
    subjectId: String(target.id),
  });
  if (await Report.exists({ openKey: key })) throw duplicateError();

  const recent = await Report.countDocuments({
    reporterType: reporter.role,
    reporterId: reporter.id,
    submittedAt: { $gte: new Date(Date.now() - DAY_MS) },
  });
  if (recent >= MAX_REPORTS_PER_DAY)
    throw new HttpError(
      429,
      "You have reached today's report limit. Please try again tomorrow.",
    );

  const chosenCategory = requestedCategory || target.category;
  // Priority follows the category (safety / harassment first); "other" uses the platform default.
  const config = await getModerationReportConfig();
  const priority = priorityForCategory(chosenCategory, config.defaultPriority);
  const submittedAt = new Date();

  // Stage 5: compute admin-only anti-abuse flags (serial reporter + possible retaliation).
  // Never reduces priority, never blocks filing, and never revealed to reporter or subject.
  const flags = [];
  const flagTimeline = [];
  try {
    const reporterStats = await computeReporterStats(reporter.role, reporter.id, config);
    if (reporterStats.flagged) {
      const detail = `${reporterStats.dismissed90d} of ${reporterStats.total90d} reports dismissed in last ${SERIAL_REPORTER_WINDOW_DAYS}d (${reporterStats.dismissedPct}%)`;
      flags.push({ type: "serial_reporter", at: submittedAt, detail });
      flagTimeline.push({ action: "flag:serial_reporter", detail, actor: "System", at: submittedAt });
    }
    if (target.owner?.type && target.owner?.id) {
      const retCutoff = new Date(submittedAt.getTime() - RETALIATION_WINDOW_DAYS * DAY_MS);
      const retaliation = await (Report as any).findOne({
        type: { $ne: "appeal" },
        reporterType: target.owner.type,
        reporterId: target.owner.id,
        $and: [
          {
            $or: [
              { status: { $in: ["open", "under_review"] } },
              { submittedAt: { $gte: retCutoff } },
            ],
          },
          {
            $or: [
              { targetAccountType: reporter.role, targetAccountId: reporter.id },
              { targetAccountId: { $exists: false }, subjectType: reporter.role, subjectId: reporter.id },
              ...(subjectType === "job" ? [{ subjectType: "job", subjectId: target.id }] : []),
            ],
          },
        ],
      })
        .select("reference")
        .lean();
      if (retaliation) {
        const detail = `Reported party filed report ${retaliation.reference} within ${RETALIATION_WINDOW_DAYS} days`;
        flags.push({ type: "possible_retaliation", at: submittedAt, detail });
        flagTimeline.push({ action: "flag:possible_retaliation", detail, actor: "System", at: submittedAt });
      }
    }
  } catch (err) {
    console.error("[reports] anti-abuse flag computation skipped:", err.message);
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const reportId = new mongoose.Types.ObjectId();
      const attachments = evidenceFiles.map((file) => ({
        id: file.id,
        name: file.name,
        url: `/api/reports/mine/${reportId}/evidence/${file.id}`,
        contentType: file.contentType,
        sizeBytes: file.sizeBytes,
        uploadedAt: file.uploadedAt,
      }));
      const report = await (Report as any).create({
        _id: reportId,
        reference: referenceFor(),
        category: chosenCategory,
        reporterType: reporter.role,
        reporterId: reporter.id,
        reporterName: who.name,
        reporterEmail: who.email,
        reporterPhone: who.phone,
        subjectType,
        subjectId: target.id,
        subjectLabel: target.label,
        targetAccountType: target.owner?.type,
        targetAccountId: target.owner?.id,
        description,
        attachments,
        evidenceFiles,
        flags,
        priority,
        submittedAt,
        dueAt: dueAtFor(priority, submittedAt, config.deadlineHours),
        timeline: [
          {
            action: "submitted",
            detail: "",
            actor: `${cap(reporter.role)}: ${who.name || "Unknown"}`,
          },
          ...flagTimeline,
        ],
      });
      // Let the reported party know a report exists (never who filed it). Must not fail the filing.
      // Safety and harassment reports are held back: telling the reported person straight away
      // could put the reporter at risk. They are told when an admin takes action.
      if (!isDelayedDisclosure(report.category)) {
        try {
          await notifyReportSubject(report, "received", target.owner);
        } catch (err) {
          console.error("[reports] could not notify the reported party:", err.message);
        }
      }
      return {
        success: true,
        message: "Report submitted. Our team will review it.",
        reference: report.reference,
      };
    } catch (err) {
      // Two simultaneous submissions: the unique index lets only one through.
      if (isDuplicateKey(err, "openKey")) throw duplicateError();
      if (isDuplicateKey(err, "reference")) continue;
      throw err;
    }
  }
  throw new HttpError(500, "Could not submit report");
}

// ── Reporter's own view ────────────────────────────────────────────────────────────────────
// Privacy: a reporter sees only their own reports and a generic status history. Admin notes,
// resolution text, assignee names and other reporters are never included.

const MY_REPORT_STATUS_LABEL = {
  open: "Submitted",
  under_review: "Under review",
  resolved: "Resolved",
  rejected: "Closed",
};

const MY_TIMELINE_LABEL = {
  submitted: "Report submitted",
  "status:under_review": "Our team started reviewing your report",
  "status:resolved": "Your report was reviewed and resolved",
  "status:rejected": "Your report was reviewed and closed with no action",
};

const myReportDto = (r, { withTimeline = false } = {}) => ({
  id: String(r._id),
  reference: r.reference,
  status: r.status,
  statusLabel: MY_REPORT_STATUS_LABEL[r.status] || "Submitted",
  isClosed: r.status === "resolved" || r.status === "rejected",
  category: r.category || "other",
  subjectType: r.subjectType,
  subjectLabel: r.subjectLabel || "",
  description: r.description,
  outcome: r.outcome || "",
  outcomeMessage: r.reporterOutcomeMessage || "",
  withdrawnAt: r.withdrawnAt || null,
  reReviewRequestedAt: r.reReviewRequestedAt || null,
  canRequestReReview: r.status === "rejected" && !r.withdrawnAt && !r.reReviewRequestedAt,
  attachments: (r.attachments || []).map((a) => ({
    id: a.id || "",
    name: a.name || "Evidence",
    url: a.id ? `/api/reports/mine/${r._id}/evidence/${a.id}` : a.url || "",
  })),
  submittedAt: r.submittedAt || r.createdAt,
  updatedAt: r.updatedAt,
  resolvedAt: r.resolvedAt || null,
  ...(withTimeline
    ? {
        updates: (r.timeline || [])
          .filter((t) => MY_TIMELINE_LABEL[t.action])
          .map((t) => {
            const status = t.action === "submitted" ? "open" : t.action.replace("status:", "");
            const isClosing = status === "resolved" || status === "rejected";
            return {
              status,
              label:
                isClosing && r.reporterOutcomeMessage && status === r.status
                  ? r.reporterOutcomeMessage
                  : MY_TIMELINE_LABEL[t.action],
              at: t.at,
            };
          }),
      }
    : {}),
});

const ownReports = (reporter) => ({
  reporterType: reporter.role,
  reporterId: reporter.id,
  type: { $ne: "appeal" },
});

export async function listMyReports(reporter, { page = 1, limit = 20 } = {}) {
  if (!mongoose.isValidObjectId(reporter?.id)) throw new HttpError(401, "Invalid account");
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const filter = ownReports(reporter);
  const [rows, total, openCount] = await Promise.all([
    (Report as any).find(filter)
      .sort({ submittedAt: -1, _id: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Report.countDocuments(filter),
    Report.countDocuments({ ...filter, status: { $in: ["open", "under_review"] } }),
  ]);
  return {
    reports: rows.map((r) => myReportDto(r)),
    total,
    openCount,
    page: safePage,
    hasMore: safePage * safeLimit < total,
  };
}

export async function getMyReport(reporter, id) {
  if (!mongoose.isValidObjectId(reporter?.id)) throw new HttpError(401, "Invalid account");
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Report not found");
  const report = await (Report as any).findOne({ _id: id, ...ownReports(reporter) }).lean();
  // Same answer for "missing" and "someone else's": never confirm that another report exists.
  if (!report) throw new HttpError(404, "Report not found");
  return myReportDto(report, { withTimeline: true });
}

// ── The reported party's view ("Reports about me") ─────────────────────────────────────────
// The reporter is NEVER included: no name, id, email, phone or role, and NOT the reporter's own
// words, which can identify them. The reported party sees the category, what was reported (the
// job or account), the status, and the messages the team chose to show them (warning / action /
// outcome). Internal notes, resolution text and admin names stay private. Safety and harassment
// reports stay hidden until an admin sends a warning or action.

const ABOUT_ME_STATUS_LABEL = {
  open: "Received",
  under_review: "Under review",
  resolved: "Resolved",
  rejected: "Closed, no action",
};

const aboutMeDto = (r, appealWindowDays = APPEAL_WINDOW_DAYS) => {
  const now = Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;
  return {
    id: String(r._id),
    reference: r.reference,
    status: r.status,
    statusLabel: ABOUT_ME_STATUS_LABEL[r.status] || "Received",
    isClosed: r.status === "resolved" || r.status === "rejected",
    // What was reported: "job" means one of this employer's jobs; otherwise the account itself.
    subjectType: r.subjectType,
    subjectLabel: r.subjectLabel || "",
    category: r.category || "other",
    submittedAt: r.submittedAt || r.createdAt,
    resolvedAt: r.resolvedAt || null,
    appealDeadline: r.appealDeadline || null,
    notices: (r.subjectNotices || []).map((n) => {
      const isAction = n.kind === "warning" || n.kind === "job_suspended";
      const withinNoticeWindow = n.at && new Date(n.at).getTime() + appealWindowDays * DAY_MS > now;
      const withinCloseWindow = !r.appealDeadline || new Date(r.appealDeadline).getTime() > now;
      return {
        kind: n.kind,
        message: n.message,
        at: n.at,
        canAppeal: Boolean(isAction && withinNoticeWindow && withinCloseWindow),
      };
    }),
    reply: r.subjectReply?.text
      ? {
          text: r.subjectReply.text,
          createdAt: r.subjectReply.createdAt,
          updatedAt: r.subjectReply.updatedAt,
          editCount: r.subjectReply.editCount || 0,
          canEdit: r.status === "under_review" && canEditSubjectReply(r.subjectReply),
        }
      : null,
    jobFixedAt: r.subjectJobFixedAt || null,
    jobFixedNote: r.subjectJobFixedNote || "",
  };
};

export async function listReportsAboutMe(account, { page = 1, limit = 20 } = {}) {
  if (!mongoose.isValidObjectId(account?.id)) throw new HttpError(401, "Invalid account");
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const filter = {
    type: { $ne: "appeal" },
    $and: [
      {
        $or: [
          { targetAccountType: account.role, targetAccountId: account.id },
          // Reports saved before targetAccount existed: the subject itself is this account.
          { targetAccountId: { $exists: false }, subjectType: account.role, subjectId: account.id },
        ],
      },
      // Safety / harassment reports stay hidden until an admin sent a warning or action notice.
      {
        $or: [
          { category: { $nin: DELAYED_DISCLOSURE_CATEGORIES } },
          { subjectNotices: { $elemMatch: { kind: { $ne: "outcome" } } } },
        ],
      },
    ],
  };
  const [{ appealWindowDays }, rows, total, openCount] = await Promise.all([
    getModerationReportConfig(),
    (Report as any).find(filter)
      .sort({ submittedAt: -1, _id: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Report.countDocuments(filter),
    Report.countDocuments({ ...filter, status: { $in: ["open", "under_review"] } }),
  ]);
  return {
    reports: rows.map((r) => aboutMeDto(r, appealWindowDays)),
    total,
    openCount,
    page: safePage,
    hasMore: safePage * safeLimit < total,
  };
}

// ── Stage 2: Reporter & Reported-person actions ───────────────────────────────────────────

const subjectTargetOf = (report) => {
  if (report.targetAccountType && report.targetAccountId)
    return { type: report.targetAccountType, id: report.targetAccountId };
  if (["worker", "employer"].includes(report.subjectType) && report.subjectId)
    return { type: report.subjectType, id: report.subjectId };
  return null;
};

const aboutMeScope = (account, id) => ({
  _id: id,
  type: { $ne: "appeal" },
  $or: [
    { targetAccountType: account.role, targetAccountId: account.id },
    { targetAccountId: { $exists: false }, subjectType: account.role, subjectId: account.id },
  ],
});

/** Reporter adds extra details (and optional photos, max 3 total) while the report is open or under review. Visible to admins only. */
export async function addMyReportDetails(reporter, id, { text: rawText, attachments: rawAttachments }: any = {}) {
  if (!mongoose.isValidObjectId(reporter?.id)) throw new HttpError(401, "Invalid account");
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Report not found");
  const report = await (Report as any).findOne({ _id: id, ...ownReports(reporter) }).select("+evidenceFiles");
  if (!report) throw new HttpError(404, "Report not found");
  if (report.status !== "open" && report.status !== "under_review")
    throw new HttpError(409, "You can only add details while the report is open.");

  const existingCount = (report.attachments || []).length;
  const newFiles = parseEvidenceInput(rawAttachments, { existingCount });
  const hasText = typeof rawText === "string" && rawText.trim().length > 0;
  if (!hasText && !newFiles.length)
    throw new HttpError(400, "Add details or attach at least one photo.");

  const cleaned = hasText
    ? cleanBoundedText(rawText, {
        min: REPORT_DETAILS_MIN,
        max: REPORT_DETAILS_MAX,
        label: "details",
      })
    : `Added ${newFiles.length} evidence photo${newFiles.length === 1 ? "" : "s"}`;

  const now = new Date();
  if (newFiles.length) {
    report.evidenceFiles.push(...newFiles);
    report.attachments.push(
      ...newFiles.map((file) => ({
        id: file.id,
        name: file.name,
        url: `/api/reports/mine/${report._id}/evidence/${file.id}`,
        contentType: file.contentType,
        sizeBytes: file.sizeBytes,
        uploadedAt: file.uploadedAt,
      })),
    );
  }
  report.timeline.push({
    action: "reporter_details",
    detail: cleaned,
    actor: `${cap(reporter.role)}: ${report.reporterName || "Reporter"}`,
    at: now,
  });
  await report.save();

  try {
    await notifyModerationAdmins({
      type: "report_reporter_details",
      title: `New details on ${report.reference}`,
      message: `The reporter added more details to report ${report.reference}.`,
      dedupeKey: `report_details:${report.reference}:${now.getTime()}`,
      meta: { reportId: String(report._id), reference: report.reference },
    });
  } catch (err) {
    console.error("[reports] admin details notification failed:", err.message);
  }

  return { success: true, report: myReportDto(report.toObject(), { withTimeline: true }) };
}

/** Reporter reads an evidence photo they uploaded on their own report. Never accessible to others. */
export async function getMyReportEvidence(reporter, reportId, evidenceId) {
  if (!mongoose.isValidObjectId(reporter?.id)) throw new HttpError(401, "Invalid account");
  if (!mongoose.isValidObjectId(reportId) || typeof evidenceId !== "string" || !evidenceId)
    throw new HttpError(404, "Evidence not found");
  const report = await (Report as any).findOne({ _id: reportId, ...ownReports(reporter) })
    .select("+evidenceFiles")
    .lean();
  if (!report) throw new HttpError(404, "Evidence not found");
  const file = (report.evidenceFiles || []).find((f) => f.id === evidenceId);
  if (!file) throw new HttpError(404, "Evidence not found");
  return { contentType: file.contentType, data: Buffer.from(file.data.buffer || file.data), name: file.name };
}

/** Reporter withdraws an open/under_review report. Frees duplicate slot and keeps the report record. */
export async function withdrawMyReport(reporter, id, { reason }: any = {}) {
  if (!mongoose.isValidObjectId(reporter?.id)) throw new HttpError(401, "Invalid account");
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Report not found");
  const report = await (Report as any).findOne({ _id: id, ...ownReports(reporter) });
  if (!report) throw new HttpError(404, "Report not found");
  if (report.status !== "open" && report.status !== "under_review")
    throw new HttpError(409, "This report is already closed.");

  const cleanedReason =
    typeof reason === "string" && reason.trim()
      ? cleanBoundedText(reason, { min: 1, max: 500, label: "reason" })
      : "";
  const wasDisclosed = isDisclosedToSubject(report);
  const now = new Date();
  const subjectMsg = "This report was withdrawn by the person who filed it.";

  report.status = "rejected";
  report.outcome = "withdrawn";
  report.withdrawnAt = now;
  report.closedAt = now;
  report.resolvedAt = now;
  report.reporterOutcomeMessage = "You withdrew this report.";
  if (wasDisclosed) {
    report.subjectOutcomeMessage = subjectMsg;
    report.subjectNotices.push({ kind: "outcome", message: subjectMsg, at: now });
  }
  report.timeline.push({
    action: "withdrawn",
    detail: cleanedReason,
    actor: `${cap(reporter.role)}: ${report.reporterName || "Reporter"}`,
    at: now,
  });
  await report.save();

  try {
    await notifyModerationAdmins({
      type: "report_withdrawn",
      title: `Report withdrawn: ${report.reference}`,
      message: `Report ${report.reference} was withdrawn by the reporter.`,
      dedupeKey: `report_withdrawn:${report.reference}`,
      meta: { reportId: String(report._id), reference: report.reference },
    });
    if (wasDisclosed) {
      await notifyReportSubject(report, "outcome", subjectTargetOf(report), subjectMsg);
    }
  } catch (err) {
    console.error("[reports] withdraw notification failed:", err.message);
  }

  return { success: true, report: myReportDto(report.toObject(), { withTimeline: true }) };
}

/** Reporter requests ONE re-review of a dismissed report. Routes to a different admin. */
export async function requestReportReReview(reporter, id, { reason }: any = {}) {
  if (!mongoose.isValidObjectId(reporter?.id)) throw new HttpError(401, "Invalid account");
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Report not found");
  const report = await (Report as any).findOne({ _id: id, ...ownReports(reporter) });
  if (!report) throw new HttpError(404, "Report not found");
  if (report.reReviewRequestedAt)
    throw new HttpError(409, "You have already requested a re-review for this report.");
  if (report.status !== "rejected" || report.withdrawnAt)
    throw new HttpError(409, "Only dismissed reports can be sent for re-review.");

  const cleanedReason =
    typeof reason === "string" && reason.trim()
      ? cleanBoundedText(reason, { min: 3, max: REPORT_DETAILS_MAX, label: "reason" })
      : "";
  const now = new Date();
  const excludedAdminId = report.closedBy || report.assignedTo || null;
  const { deadlineHours } = await getModerationReportConfig();

  report.reReviewRequestedAt = now;
  report.reReviewReason = cleanedReason;
  report.reReviewExcludedAdminId = excludedAdminId;
  report.status = "under_review";
  report.closedAt = undefined;
  report.appealDeadline = undefined;
  report.resolvedAt = undefined;
  report.overdueAlertedAt = undefined;
  report.dueAt = dueAtFor(report.priority, now, deadlineHours);

  const otherAdmins = await (Admin as any).find({
    status: "active",
    ...(excludedAdminId ? { _id: { $ne: excludedAdminId } } : {}),
    $or: [
      { accountType: ADMIN_ACCOUNT_TYPES.SUPER_ADMIN },
      { permissions: ADMIN_PERMISSIONS.REPORTS_MANAGE },
    ],
  })
    .select("_id name")
    .lean();

  if (otherAdmins.length) {
    report.assignedTo = otherAdmins[0]._id;
    report.assignedToName = otherAdmins[0].name;
  } else if (excludedAdminId && report.assignedTo && String(report.assignedTo) === String(excludedAdminId)) {
    report.assignedTo = undefined;
    report.assignedToName = "";
  }

  report.timeline.push({
    action: "rereview_requested",
    detail: cleanedReason,
    actor: `${cap(reporter.role)}: ${report.reporterName || "Reporter"}`,
    at: now,
  });

  try {
    await report.save();
  } catch (err) {
    if (isDuplicateKey(err, "openKey"))
      throw new HttpError(409, "You already have another open report on this target.");
    throw err;
  }

  try {
    await notifyModerationAdmins({
      type: "report_rereview_requested",
      title: `Re-review requested: ${report.reference}`,
      message: `The reporter requested a re-review of dismissed report ${report.reference}.`,
      dedupeKey: `report_rereview:${report.reference}`,
      meta: { reportId: String(report._id), reference: report.reference },
      excludeAdminId: excludedAdminId ? String(excludedAdminId) : undefined,
    });
  } catch (err) {
    console.error("[reports] re-review notification failed:", err.message);
  }

  return { success: true, report: myReportDto(report.toObject(), { withTimeline: true }) };
}

/** Reported person replies with their side while under review (one reply + one edit within 24h). */
export async function replyToReportAboutMe(account, id, { text: rawText }: any = {}) {
  if (!mongoose.isValidObjectId(account?.id)) throw new HttpError(401, "Invalid account");
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Report not found");
  const report = await (Report as any).findOne(aboutMeScope(account, id));
  if (!report || !isDisclosedToSubject(report)) throw new HttpError(404, "Report not found");
  if (report.status !== "under_review")
    throw new HttpError(409, "You can only reply while the report is under review.");

  const cleaned = cleanBoundedText(rawText, {
    min: SUBJECT_REPLY_MIN,
    max: SUBJECT_REPLY_MAX,
    label: "reply",
  });
  const now = new Date();
  const isEdit = Boolean(report.subjectReply?.text);
  if (!isEdit) {
    report.subjectReply = { text: cleaned, createdAt: now, updatedAt: now, editCount: 0 };
    report.timeline.push({
      action: "subject_reply",
      detail: cleaned,
      actor: `${cap(account.role)} (reported party)`,
      at: now,
    });
  } else {
    if (!canEditSubjectReply(report.subjectReply, now))
      throw new HttpError(409, "You can only edit your reply once within 24 hours.");
    report.subjectReply.text = cleaned;
    report.subjectReply.updatedAt = now;
    report.subjectReply.editCount = (report.subjectReply.editCount || 0) + 1;
    report.timeline.push({
      action: "subject_reply_edited",
      detail: cleaned,
      actor: `${cap(account.role)} (reported party)`,
      at: now,
    });
  }
  await report.save();

  // Notify admins only — NEVER notify the reporter.
  try {
    await notifyModerationAdmins({
      type: "report_subject_reply",
      title: `Reply on report ${report.reference}`,
      message: `The reported party ${isEdit ? "updated their reply" : "replied"} on ${report.reference}.`,
      dedupeKey: `report_subject_reply:${report.reference}:${now.getTime()}`,
      meta: { reportId: String(report._id), reference: report.reference },
    });
  } catch (err) {
    console.error("[reports] admin reply notification failed:", err.message);
  }

  return { success: true, report: aboutMeDto(report.toObject()) };
}

/** Employer marks a reported job as fixed with a short note. Admins decide whether to close. */
export async function markReportedJobFixed(account, id, { note }: any = {}) {
  if (!mongoose.isValidObjectId(account?.id)) throw new HttpError(401, "Invalid account");
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Report not found");
  const report = await (Report as any).findOne(aboutMeScope(account, id));
  if (!report || !isDisclosedToSubject(report)) throw new HttpError(404, "Report not found");
  if (report.subjectType !== "job")
    throw new HttpError(400, "Only job reports can be marked as fixed.");
  if (report.status !== "open" && report.status !== "under_review")
    throw new HttpError(409, "This report is closed.");

  const cleaned = cleanBoundedText(note, {
    min: REPORT_DETAILS_MIN,
    max: REPORT_DETAILS_MAX,
    label: "note",
  });
  const now = new Date();
  report.subjectJobFixedAt = now;
  report.subjectJobFixedNote = cleaned;
  report.timeline.push({
    action: "subject_job_fixed",
    detail: cleaned,
    actor: `${cap(account.role)} (job owner)`,
    at: now,
  });
  await report.save();

  try {
    await notifyModerationAdmins({
      type: "report_job_fixed",
      title: `Job marked fixed on ${report.reference}`,
      message: `The employer marked the reported job fixed on ${report.reference}.`,
      dedupeKey: `report_job_fixed:${report.reference}:${now.getTime()}`,
      meta: { reportId: String(report._id), reference: report.reference },
    });
  } catch (err) {
    console.error("[reports] admin job-fixed notification failed:", err.message);
  }

  return { success: true, report: aboutMeDto(report.toObject()) };
}
