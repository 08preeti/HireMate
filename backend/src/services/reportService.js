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
    };
  }
  if (targetType === "worker") {
    const w = await Worker.findById(targetId).select("name").lean();
    if (!w) throw new HttpError(404, "Worker not found");
    return { id: w._id, label: w.name || "Worker", category: "other" };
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
 * The reply only confirms the reporter's own submission: it never includes
 * identity details, and the reported party is never told a report exists.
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
