import mongoose from "mongoose";
import Report, {
  REPORT_CATEGORIES,
  REPORT_PRIORITIES,
  openReportKey,
} from "../models/Report.js";
import Setting from "../models/Setting.js";
import Job from "../models/Job.js";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import { ROLES } from "../constants/roles.js";
import { notifyReportSubject } from "./notificationService.js";
import { HttpError } from "../utils/httpError.js";
import {
  MAX_REPORTS_PER_DAY,
  assertTargetAllowed,
  cleanReason,
  referenceFor,
} from "../utils/reportRules.js";

export { MAX_REPORTS_PER_DAY };

const DAY_MS = 24 * 60 * 60 * 1000;
const text = (field) => field?.en || field?.hi || field?.mr || "";

export async function defaultReportPriority() {
  try {
    const setting = await Setting.findOne({ key: "platform" })
      .select("moderation.defaultReportPriority")
      .lean();
    const value = setting?.moderation?.defaultReportPriority;
    return REPORT_PRIORITIES.includes(value) ? value : "medium";
  } catch {
    return "medium";
  }
}

async function loadReporter({ id, role }) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(401, "Invalid account");
  if (role === ROLES.EMPLOYER) {
    const e = await Employer.findById(id)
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
  const e = await Employer.findById(targetId)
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
}) {
  assertTargetAllowed(reporter?.role, targetType);
  const description = cleanReason(reason);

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

  const priority = await defaultReportPriority();
  const chosenCategory = REPORT_CATEGORIES.includes(category)
    ? category
    : target.category;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const report = await Report.create({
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
        priority,
        timeline: [
          {
            action: "submitted",
            detail: "",
            actor: `${cap(reporter.role)}: ${who.name || "Unknown"}`,
          },
        ],
      });
      // Let the reported party know a report exists (never who filed it). Must not fail the filing.
      try {
        await notifyReportSubject(report, "received", target.owner);
      } catch (err) {
        console.error("[reports] could not notify the reported party:", err.message);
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
  submittedAt: r.submittedAt || r.createdAt,
  updatedAt: r.updatedAt,
  resolvedAt: r.resolvedAt || null,
  ...(withTimeline
    ? {
        updates: (r.timeline || [])
          .filter((t) => MY_TIMELINE_LABEL[t.action])
          .map((t) => ({
            status: t.action === "submitted" ? "open" : t.action.replace("status:", ""),
            label: MY_TIMELINE_LABEL[t.action],
            at: t.at,
          })),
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
    Report.find(filter)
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
  const report = await Report.findOne({ _id: id, ...ownReports(reporter) }).lean();
  // Same answer for "missing" and "someone else's": never confirm that another report exists.
  if (!report) throw new HttpError(404, "Report not found");
  return myReportDto(report, { withTimeline: true });
}

// ── The reported party's view ("Reports about me") ─────────────────────────────────────────
// The reporter is NEVER included: no name, id, email, phone or role. The reported party sees
// what was reported, the reason given, the status, and any warning / action / outcome the team
// chose to show them. Internal notes, resolution text and admin names stay private.

const ABOUT_ME_STATUS_LABEL = {
  open: "Received",
  under_review: "Under review",
  resolved: "Resolved",
  rejected: "Closed, no action",
};

const aboutMeDto = (r) => ({
  id: String(r._id),
  reference: r.reference,
  status: r.status,
  statusLabel: ABOUT_ME_STATUS_LABEL[r.status] || "Received",
  isClosed: r.status === "resolved" || r.status === "rejected",
  // What was reported: "job" means one of this employer's jobs; otherwise the account itself.
  subjectType: r.subjectType,
  subjectLabel: r.subjectLabel || "",
  reason: r.description,
  submittedAt: r.submittedAt || r.createdAt,
  resolvedAt: r.resolvedAt || null,
  notices: (r.subjectNotices || []).map((n) => ({ kind: n.kind, message: n.message, at: n.at })),
});

export async function listReportsAboutMe(account, { page = 1, limit = 20 } = {}) {
  if (!mongoose.isValidObjectId(account?.id)) throw new HttpError(401, "Invalid account");
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const filter = {
    type: { $ne: "appeal" },
    $or: [
      { targetAccountType: account.role, targetAccountId: account.id },
      // Reports saved before targetAccount existed: the subject itself is this account.
      { targetAccountId: { $exists: false }, subjectType: account.role, subjectId: account.id },
    ],
  };
  const [rows, total, openCount] = await Promise.all([
    Report.find(filter)
      .sort({ submittedAt: -1, _id: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Report.countDocuments(filter),
    Report.countDocuments({ ...filter, status: { $in: ["open", "under_review"] } }),
  ]);
  return {
    reports: rows.map(aboutMeDto),
    total,
    openCount,
    page: safePage,
    hasMore: safePage * safeLimit < total,
  };
}
