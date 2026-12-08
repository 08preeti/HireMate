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

// What an administrator needs to see in the audit trail for a suspension change: nothing else about
// the account (no contact details, no credentials) is copied into the log.
const suspensionState = (employer) => ({
  status: employer.status || "active",
  suspensionReason: employer.suspensionReason || "",
  suspendedAt: employer.suspendedAt ? new Date(employer.suspendedAt).toISOString() : null,
});

const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  rating: { rating: -1, _id: -1 },
  name: { companyName: 1, _id: 1 },
};

const mapById = (docs) => new Map(docs.map((doc) => [String(doc._id), doc]));

export async function listEmployers(rawQuery = {}) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const filter = {};
  if (rawQuery.status === "suspended") filter.status = "suspended";
  else if (rawQuery.status === "active") filter.status = { $ne: "suspended" };
  const industry = cleanText(rawQuery.industry, 100);
  if (industry) filter.industry = new RegExp(`^${escapeRegex(industry)}$`, "i");
  const location = cleanText(rawQuery.location, 100);
  if (location) filter.city = new RegExp(`^${escapeRegex(location)}$`, "i");
  if (rawQuery.verified === "true") filter.verified = true;
  if (rawQuery.verified === "false") filter.verified = { $ne: true };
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

  const sort = SORTS[rawQuery.sort] || SORTS.newest;
  const [rows, total] = await Promise.all([
    Employer.find(filter).sort(sort).skip(skip).limit(limit).lean(),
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
  const appsMap = new Map(applicationCounts.map((row) => [String(row._id), row.count]));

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
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Employer not found");
  const employer = await Employer.findById(id).lean();
  if (!employer) throw new HttpError(404, "Employer not found");

  const [jobs, applications, completedWork] = await Promise.all([
    Job.find({ employer: employer._id }).sort({ createdAt: -1, _id: -1 }).limit(50).lean(),
    Application.find({ employer: employer._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .lean(),
    Application.countDocuments({ employer: employer._id, status: "completed" }),
  ]);

  const workerIds = [...new Set(applications.map((a) => a.worker).filter(Boolean).map(String))];
  const jobIds = [...new Set(applications.map((a) => a.job).filter(Boolean).map(String))];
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
  const appCountByJob = new Map(applicationCounts.map((row) => [String(row._id), row.count]));

  return {
    ...employerSummary(employer),
    jobs: jobs.map((job) =>
      jobSummary(job, {
        employer,
        applicationCount: appCountByJob.get(String(job._id)) || 0,
      }),
    ),
    applications: applications.map((application) =>
      applicationSummary(application, {
        employer,
        worker: workerById.get(String(application.worker)),
        job: appJobById.get(String(application.job)),
      }),
    ),
    completedWork,
    jobStats: Object.fromEntries(jobStats.map((row) => [row._id || "approved", row.count])),
  };
}

export async function suspendEmployer(req) {
  const employer = await Employer.findById(req.params.id);
  if (!employer) throw new HttpError(404, "Employer not found");
  if (employer.status === "suspended")
    throw new HttpError(409, "This employer is already suspended.");
  const reason = cleanText(req.body?.reason, 1000);
  if (reason.length < 5) throw new HttpError(400, "Provide a clear reason (at least 5 characters).");
  if (req.body?.confirmation !== true) throw new HttpError(400, "Confirm this action before continuing.");

  const before = suspensionState(employer);
  employer.status = "suspended";
  employer.suspensionReason = reason;
  employer.suspendedAt = new Date();
  employer.suspendedBy = req.admin?._id;
  await employer.save();

  await auditFromRequest(req, {
    action: "employer.suspended",
    module: "employers",
    targetType: "employer",
    targetId: employer._id,
    targetLabel: employer.companyName,
    details: { reason },
    before,
    after: suspensionState(employer),
  });

  return { status: employer.status };
}

export async function reactivateEmployer(req) {
  const employer = await Employer.findById(req.params.id);
  if (!employer) throw new HttpError(404, "Employer not found");
  if (employer.status === "active") throw new HttpError(409, "This employer is already active.");
  const previousReason = employer.suspensionReason;
  const before = suspensionState(employer);

  employer.status = "active";
  employer.suspensionReason = "";
  employer.suspendedAt = undefined;
  employer.suspendedBy = undefined;
  await employer.save();

  await auditFromRequest(req, {
    action: "employer.reactivated",
    module: "employers",
    targetType: "employer",
    targetId: employer._id,
    targetLabel: employer.companyName,
    details: { reason: cleanText(req.body?.reason, 1000), previousSuspensionReason: previousReason },
    before,
    after: suspensionState(employer),
  });

  return { status: employer.status };
}