import mongoose from "mongoose";
import Job from "../models/Job.js";
import Employer from "../models/Employer.js";
import Application from "../models/Application.js";
import { buildStats } from "../constants/jobRules.js";
import { HttpError } from "../utils/httpError.js";
import { escapeRegex } from "../utils/adminWorkerQuery.js";
import {
  JOB_SORTS,
  buildJobFilter,
  parseJobListQuery,
  shapeJobDetail,
  shapeJobListItem,
} from "../utils/adminJobQuery.js";

// Photo bytes (`photos`) are `select: false` on the model and are never requested here.
const LIST_FIELDS =
  "jobTitle location employer companyName category city salary salaryUnit jobType vacancies filledPositions status isUrgent createdAt";

export async function listJobs(rawQuery) {
  const opts = parseJobListQuery(rawQuery);
  const employerIds = opts.search
    ? (
        await (Employer as any).find({
          $or: [
            { companyName: new RegExp(escapeRegex(opts.search), "i") },
            { email: new RegExp(escapeRegex(opts.search), "i") },
          ],
        })
          .select("_id")
          .limit(200)
          .lean()
      ).map((e) => e._id)
    : [];
  const filter = buildJobFilter(opts, employerIds);

  const [total, rows] = await Promise.all([
    Job.countDocuments(filter),
    Job.find(filter)
      .sort(JOB_SORTS[opts.sort])
      .skip((opts.page - 1) * opts.limit)
      .limit(opts.limit)
      .select(LIST_FIELDS)
      .populate({ path: "employer", select: "companyName" })
      .lean(),
  ]);

  const ids = rows.map((j) => j._id);
  const counts = ids.length
    ? await Application.aggregate([
        { $match: { job: { $in: ids } } },
        { $group: { _id: "$job", count: { $sum: 1 } } },
      ])
    : [];
  const countBy = new Map(counts.map((c) => [String(c._id), c.count]));

  return {
    jobs: rows.map((j) => shapeJobListItem(j, countBy.get(String(j._id)) || 0)),
    pagination: {
      page: opts.page,
      limit: opts.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / opts.limit)),
    },
  };
}

/** Values for the list's category filter, taken from real jobs. */
export async function getJobFilterOptions() {
  const categories = await Job.distinct("category", { category: { $nin: ["", null] } });
  return { categories: categories.filter(Boolean).sort((a, b) => a.localeCompare(b)).slice(0, 100) };
}

export async function getJobDetail(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Job not found");
  const job = await Job.findById(id).lean();
  if (!job) throw new HttpError(404, "Job not found");

  const [employer, employerJobCount, byStatus] = await Promise.all([
    // The password hash is never selected.
    (Employer as any).findById(job.employer).select("companyName email createdAt").lean(),
    Job.countDocuments({ employer: job.employer }),
    Application.aggregate([
      { $match: { job: job._id } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const statusCounts = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  return shapeJobDetail(job, {
    employer,
    employerJobCount,
    stats: { byStatus: statusCounts, ...buildStats(statusCounts) },
  });
}
