import mongoose from "mongoose";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import { HttpError } from "../utils/httpError.js";
import {
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
  toInt,
} from "../utils/adminPortalUtils.js";
import { resolveJobModeration } from "../utils/adminPortalGuards.js";
import { applicationSummary, jobSummary } from "./adminPortalShapers.js";
import { auditFromRequest } from "./adminAuditService.js";
import { applyJobModerationEffects } from "./jobModerationEffects.js";

const LIFECYCLE_DB = {
  open: ["active"],
  closed: ["closed", "completed"],
  filled: ["filled"],
  paused: [],
};

const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  salary: { salary: -1, _id: -1 },
};

const mapById = (docs) => new Map(docs.map((doc) => [String(doc._id), doc]));

/** Shared by the list endpoint and the CSV export so both always apply identical filters. */
export function buildJobFilter(rawQuery: any = {}) {
  const filter: any = {};
  const category = cleanText(rawQuery.category, 100);
  if (category) filter.category = new RegExp(`^${escapeRegex(category)}$`, "i");
  const location = cleanText(rawQuery.location, 100);
  if (location) {
    const rx = new RegExp(`^${escapeRegex(location)}$`, "i");
    filter.$or = [
      { "location.en": rx },
      { "location.hi": rx },
      { "location.mr": rx },
      { city: rx },
    ];
  }
  if (rawQuery.employer && mongoose.isValidObjectId(rawQuery.employer))
    filter.employer = rawQuery.employer;
  // Jobs created before the portal existed have no moderationStatus field and
  // were implicitly approved — so "approved" must include missing values.
  if (rawQuery.moderationStatus === "approved")
    filter.moderationStatus = { $nin: ["pending", "rejected", "suspended"] };
  else if (
    ["pending", "rejected", "suspended"].includes(rawQuery.moderationStatus)
  )
    filter.moderationStatus = rawQuery.moderationStatus;
  if (rawQuery.lifecycleStatus && LIFECYCLE_DB[rawQuery.lifecycleStatus]) {
    filter.status = { $in: LIFECYCLE_DB[rawQuery.lifecycleStatus] };
  }
  const salaryMin = toInt(rawQuery.salaryMin, null, {
    min: 0,
    max: 10_000_000,
  });
  const salaryMax = toInt(rawQuery.salaryMax, null, {
    min: 0,
    max: 10_000_000,
  });
  if (salaryMin !== null || salaryMax !== null) {
    filter.salary = {
      ...(salaryMin !== null ? { $gte: salaryMin } : {}),
      ...(salaryMax !== null ? { $lte: salaryMax } : {}),
    };
  }
  const search = cleanText(rawQuery.search);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$and = [
      {
        $or: [
          { "jobTitle.en": rx },
          { "jobTitle.hi": rx },
          { "jobTitle.mr": rx },
          { "description.en": rx },
          { "location.en": rx },
          { category: rx },
          { companyName: rx },
        ],
      },
    ];
  }
  if (rawQuery.employer && !mongoose.isValidObjectId(rawQuery.employer)) {
    // A company-name style employer filter is handled through the text search.
  }
  return filter;
}

export const JOB_SORTS = SORTS;

export async function moderationCounts() {
  const rows = await Job.aggregate([
    {
      $group: {
        _id: { $ifNull: ["$moderationStatus", "approved"] },
        count: { $sum: 1 },
      },
    },
  ]);
  const counts = { pending: 0, approved: 0, rejected: 0, suspended: 0 };
  for (const row of rows) {
    if (Object.hasOwn(counts, row._id)) counts[row._id] += row.count;
  }
  return counts;
}

export async function listJobs(rawQuery: any = {}) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const filter = buildJobFilter(rawQuery);

  const sort = SORTS[rawQuery.sort] || SORTS.newest;
  const [rows, total, counts] = await Promise.all([
    Job.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Job.countDocuments(filter),
    moderationCounts(),
  ]);

  const employerIds = [
    ...new Set(
      rows
        .map((job) => job.employer)
        .filter(Boolean)
        .map(String),
    ),
  ];
  const [employers, applicationCounts] = await Promise.all([
    employerIds.length
      ? (Employer as any)
          .find({ _id: { $in: employerIds } })
          .select("-password -photo -verificationHistory")
          .lean()
      : [],
    rows.length
      ? Application.aggregate([
          { $match: { job: { $in: rows.map((job) => job._id) } } },
          { $group: { _id: "$job", count: { $sum: 1 } } },
        ])
      : [],
  ]);
  const employerById = mapById(employers);
  const countById = new Map(
    applicationCounts.map((row) => [String(row._id), row.count]),
  );

  return {
    ...paginated(
      rows.map((job) =>
        jobSummary(job, {
          employer: employerById.get(String(job.employer)),
          applicationCount: countById.get(String(job._id)) || 0,
        } as any),
      ),
      total,
      page,
      limit,
    ),
    counts,
  };
}

export async function getJobDetail(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Job not found");
  const job = await Job.findById(id).lean();
  if (!job) throw new HttpError(404, "Job not found");

  const [employer, applications] = await Promise.all([
    job.employer ? (Employer as any).findById(job.employer).lean() : null,
    Application.find({ job: job._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .lean(),
  ]);
  const workerIds = [
    ...new Set(
      applications
        .map((a) => a.worker)
        .filter(Boolean)
        .map(String),
    ),
  ];
  const workers = workerIds.length
    ? await Worker.find({ _id: { $in: workerIds } }).lean()
    : [];
  const workerById = mapById(workers);

  return {
    ...jobSummary(job, {
      employer,
      applicationCount: applications.length,
    } as any),
    skills: Array.isArray(job.skills) ? job.skills : [],
    description:
      job.description?.en ||
      job.description?.hi ||
      job.description?.mr ||
      job.summary ||
      "",
    applications: applications.map((application) =>
      applicationSummary(application, {
        job,
        employer,
        worker: workerById.get(String(application.worker)),
      }),
    ),
  };
}

export async function moderateJob(req) {
  const job = await Job.findById(req.params.id);
  if (!job) throw new HttpError(404, "Job not found");

  const { moderationStatus: next, reason } = resolveJobModeration({
    action: req.body?.action,
    confirmation: req.body?.confirmation,
    reason: req.body?.reason,
    previousModerationStatus: job.moderationStatus,
  });

  const action = req.body?.action;
  const previous = job.moderationStatus;
  const before = {
    moderationStatus: previous || "approved",
    moderationReason: job.moderationReason || "",
  };

  job.moderationStatus = next;
  job.moderationReason = reason;
  job.moderatedBy = req.admin?._id;
  job.moderatedAt = new Date();
  await job.save();

  const applications = await applyJobModerationEffects(job, previous);

  await auditFromRequest(req, {
    action: `job.${action}`,
    module: "jobs",
    targetType: "job",
    targetId: job._id,
    targetLabel:
      job.jobTitle?.en || job.jobTitle?.hi || job.jobTitle?.mr || "Job",
    details: {
      previousModerationStatus: previous,
      moderationStatus: next,
      reason,
      lifecycleStatusUnchanged: job.status,
      applications,
    },
    before,
    after: {
      moderationStatus: job.moderationStatus,
      moderationReason: job.moderationReason || "",
    },
  });

  return { moderationStatus: next, lifecycleStatus: job.status, applications };
}
