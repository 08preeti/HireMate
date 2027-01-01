import mongoose from "mongoose";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import Worker from "../models/Worker.js";
import { HttpError } from "../utils/httpError.js";
import {
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
} from "../utils/adminPortalUtils.js";
import {
  applicationSummary,
  employerSummary,
  jobSummary,
} from "./adminPortalShapers.js";
import { auditFromRequest } from "./adminAuditService.js";
import {
  reportsAgainstAccount,
  reporterStandingForAccount,
  strikesForAccount,
} from "./adminAccountReports.js";
import {
  adminApproveProfile,
  adminRejectProfile,
  adminRequestMoreInfo,
  buildVerificationSummary,
  listVerificationDocuments,
  streamVerificationDoc,
} from "./verificationService.js";
import { suspendedUntilFor } from "../utils/reportRules.js";

const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  rating: { rating: -1, _id: -1 },
  name: { companyName: 1, _id: 1 },
};

const mapById = (docs) => new Map(docs.map((doc) => [String(doc._id), doc]));

/** Shared by the list endpoint and the CSV export so both always apply identical filters. */
export function buildEmployerFilter(rawQuery: any = {}) {
  const filter: any = {};
  if (["suspended", "pending", "rejected"].includes(rawQuery.status))
    filter.status = rawQuery.status;
  // A missing status means "active" (employers created before the approval flow).
  else if (rawQuery.status === "active")
    filter.status = { $nin: ["suspended", "pending", "rejected"] };
  const industry = cleanText(rawQuery.industry, 100);
  if (industry) filter.industry = new RegExp(`^${escapeRegex(industry)}$`, "i");
  const location = cleanText(rawQuery.location, 100);
  if (location) filter.city = new RegExp(`^${escapeRegex(location)}$`, "i");
  if (rawQuery.verified === "true") filter.verified = true;
  if (rawQuery.verified === "false") filter.verified = { $ne: true };
  if (rawQuery.verificationStatus === "more_info_requested") {
    filter.verificationStatus = "more_info_requested";
  } else if (rawQuery.verificationStatus === "pending") {
    filter.$and = [
      ...(filter.$and || []),
      {
        $or: [
          { verificationStatus: "pending" },
          {
            status: "pending",
            verificationStatus: { $ne: "more_info_requested" },
          },
        ],
      },
    ];
  } else if (rawQuery.verificationStatus === "rejected") {
    filter.$and = [
      ...(filter.$and || []),
      { $or: [{ verificationStatus: "rejected" }, { status: "rejected" }] },
    ];
  } else if (rawQuery.verificationStatus === "approved") {
    filter.$and = [
      ...(filter.$and || []),
      {
        $or: [
          { verificationStatus: "approved" },
          { verified: true },
          {
            status: { $nin: ["pending", "rejected", "suspended"] },
            verificationStatus: { $exists: false },
          },
        ],
      },
    ];
  }
  const search = cleanText(rawQuery.search);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { companyName: rx },
      { contactName: rx },
      { email: rx },
      { city: rx },
      { industry: rx },
    ];
  }
  return filter;
}

export const EMPLOYER_SORTS = SORTS;

export async function listEmployers(rawQuery: any = {}) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const filter = buildEmployerFilter(rawQuery);

  const sort = SORTS[rawQuery.sort] || SORTS.newest;
  const [rows, total] = await Promise.all([
    (Employer as any)
      .find(filter)
      .select("-password -photo -verificationHistory")
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Employer.countDocuments(filter),
  ]);

  const ids = rows.map((row) => row._id);
  const [jobCounts, applicationCounts] = ids.length
    ? await Promise.all([
        Job.aggregate([
          { $match: { employer: { $in: ids } } },
          { $group: { _id: "$employer", count: { $sum: 1 } } },
        ]),
        Application.aggregate([
          { $match: { employer: { $in: ids } } },
          { $group: { _id: "$employer", count: { $sum: 1 } } },
        ]),
      ])
    : [[], []];
  const jobsMap = new Map(jobCounts.map((row) => [String(row._id), row.count]));
  const appsMap = new Map(
    applicationCounts.map((row) => [String(row._id), row.count]),
  );

  return paginated(
    rows.map((employer) => ({
      ...employerSummary(employer),
      jobCount: jobsMap.get(String(employer._id)) || 0,
      applicationCount: appsMap.get(String(employer._id)) || 0,
    })),
    total,
    page,
    limit,
  );
}

export async function getEmployerDetail(id) {
  if (!mongoose.isValidObjectId(id))
    throw new HttpError(404, "Employer not found");
  const employer = await (Employer as any).findById(id).lean();
  if (!employer) throw new HttpError(404, "Employer not found");

  const [jobs, applications, completedWork] = await Promise.all([
    Job.find({ employer: employer._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .lean(),
    Application.find({ employer: employer._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .lean(),
    Application.countDocuments({ employer: employer._id, status: "completed" }),
  ]);

  const workerIds = [
    ...new Set(
      applications
        .map((a) => a.worker)
        .filter(Boolean)
        .map(String),
    ),
  ];
  const jobIds = [
    ...new Set(
      applications
        .map((a) => a.job)
        .filter(Boolean)
        .map(String),
    ),
  ];
  const [workers, appJobs, jobStats] = await Promise.all([
    workerIds.length ? Worker.find({ _id: { $in: workerIds } }).lean() : [],
    jobIds.length ? Job.find({ _id: { $in: jobIds } }).lean() : [],
    Job.aggregate([
      { $match: { employer: employer._id } },
      { $group: { _id: "$moderationStatus", count: { $sum: 1 } } },
    ]),
  ]);
  const workerById = mapById(workers);
  const appJobById = mapById(appJobs);
  // application counts per job for this employer
  const applicationCounts = applications.length
    ? await Application.aggregate([
        { $match: { _id: { $in: applications.map((a) => a._id) } } },
        { $group: { _id: "$job", count: { $sum: 1 } } },
      ])
    : [];
  const appCountByJob = new Map(
    applicationCounts.map((row) => [String(row._id), row.count]),
  );

  const [reports, strikes, reportingActivity, docs] = await Promise.all([
    reportsAgainstAccount("employer", employer._id),
    strikesForAccount("employer", employer._id),
    reporterStandingForAccount("employer", employer._id),
    listVerificationDocuments("employer", employer._id, { forAdmin: true }),
  ]);
  const verification = await buildVerificationSummary(
    "employer",
    employer,
    docs,
    { forAdmin: true },
  );

  return {
    ...employerSummary(employer),
    suspendedUntil: employer.suspendedUntil || null,
    strikes,
    reportingActivity,
    verification,
    jobs: jobs.map((job) =>
      jobSummary(job, {
        employer,
        applicationCount: appCountByJob.get(String(job._id)) || 0,
      } as any),
    ),
    applications: applications.map((application) =>
      applicationSummary(application, {
        employer,
        worker: workerById.get(String(application.worker)),
        job: appJobById.get(String(application.job)),
      }),
    ),
    completedWork,
    jobStats: Object.fromEntries(
      jobStats.map((row) => [row._id || "approved", row.count]),
    ),
    reports,
  };
}

export async function suspendEmployer(req) {
  const employer = await (Employer as any).findById(req.params.id);
  if (!employer) throw new HttpError(404, "Employer not found");
  if (employer.status === "suspended")
    throw new HttpError(409, "This employer is already suspended.");
  if (["pending", "rejected"].includes(employer.status))
    throw new HttpError(
      409,
      "Reject this unapproved employer instead of suspending it.",
    );
  const reason = cleanText(req.body?.reason, 1000);
  if (reason.length < 5)
    throw new HttpError(400, "Provide a clear reason (at least 5 characters).");
  if (req.body?.confirmation !== true)
    throw new HttpError(400, "Confirm this action before continuing.");

  const duration = req.body?.duration || "permanent";
  const suspendedUntil = suspendedUntilFor(duration);
  const before = {
    status: employer.status || "active",
    suspensionReason: employer.suspensionReason || "",
  };

  employer.status = "suspended";
  employer.suspensionReason = reason;
  employer.suspendedAt = new Date();
  employer.suspendedUntil = suspendedUntil;
  employer.suspendedBy = req.admin?._id;
  await employer.save();

  await auditFromRequest(req, {
    action: "employer.suspended",
    module: "employers",
    targetType: "employer",
    targetId: employer._id,
    targetLabel: employer.companyName,
    details: { reason, duration, suspendedUntil },
    before,
    after: {
      status: employer.status,
      suspensionReason: employer.suspensionReason,
      suspendedAt: employer.suspendedAt,
    },
  });

  return { status: employer.status, suspendedUntil };
}

export async function reactivateEmployer(req) {
  const employer = await (Employer as any).findById(req.params.id);
  if (!employer) throw new HttpError(404, "Employer not found");
  if (employer.status === "active")
    throw new HttpError(409, "This employer is already active.");
  if (employer.status !== "suspended")
    throw new HttpError(409, "Only a suspended employer can be reactivated.");
  const previousReason = employer.suspensionReason;
  const before = {
    status: employer.status || "active",
    suspensionReason: employer.suspensionReason || "",
  };

  employer.status = "active";
  employer.suspensionReason = "";
  employer.suspendedAt = undefined;
  employer.suspendedUntil = undefined;
  employer.suspendedBy = undefined;
  await employer.save();

  await auditFromRequest(req, {
    action: "employer.reactivated",
    module: "employers",
    targetType: "employer",
    targetId: employer._id,
    targetLabel: employer.companyName,
    details: {
      reason: cleanText(req.body?.reason, 1000),
      previousSuspensionReason: previousReason,
    },
    before,
    after: {
      status: employer.status,
      suspensionReason: employer.suspensionReason || "",
    },
  });

  return { status: employer.status };
}

/**
 * "Approve" verifies the company (`verified = true`) and, for an employer that was waiting for
 * approval or was rejected, makes the account active so it can post jobs. A suspended employer must
 * be reactivated first so approval can never be used to bypass a suspension.
 */
export const approveEmployer = (req) => adminApproveProfile(req, "employer");

/** Rejects an employer that is waiting for approval. The reason is shown to the employer. */
export const rejectEmployer = (req) => adminRejectProfile(req, "employer");

export const requestEmployerVerificationInfo = (req) =>
  adminRequestMoreInfo(req, "employer");

export const getEmployerVerificationDocument = (req) =>
  streamVerificationDoc("employer", req.params.id, req.params.docId);
