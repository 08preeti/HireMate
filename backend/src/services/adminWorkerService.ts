import mongoose from "mongoose";
import Worker from "../models/Worker.js";
import Application from "../models/Application.js";
import { ACTIVE_WORK_STATUSES } from "../constants/workRules.js";
import { HttpError } from "../utils/httpError.js";
import {
  WORKER_SORTS,
  buildWorkerFilter,
  parseWorkerListQuery,
  splitSkills,
} from "../utils/adminWorkerQuery.js";

export const HISTORY_LIMIT = 100;

// Credentials and one-time codes are never selected.
const LIST_FIELDS =
  "name phone skills location gender rating totalReviews experienceYears availability createdAt";
const DETAIL_FIELDS =
  "name phone skills location gender rating totalReviews about experienceYears experienceDetails serviceAreas availability currentLocation createdAt updatedAt";

const pickLang = (field) => field?.en || field?.hi || field?.mr || "";

const shapeAvailability = (a) => ({
  isAvailable: a?.isAvailable !== false,
  days: a?.days || [],
  from: a?.from || "",
  to: a?.to || "",
});

function shapeListItem(w, applicationCount) {
  return {
    id: String(w._id),
    name: w.name || "",
    phone: w.phone || "",
    skills: splitSkills(w.skills),
    location: w.location || "",
    gender: w.gender || "",
    rating: w.rating || 0,
    totalReviews: w.totalReviews || 0,
    experienceYears: w.experienceYears ?? null,
    isAvailable: w.availability?.isAvailable !== false,
    applicationCount,
    createdAt: w.createdAt,
  };
}

export async function listWorkers(rawQuery) {
  const opts = parseWorkerListQuery(rawQuery);
  const filter = buildWorkerFilter(opts);

  const [total, rows] = await Promise.all([
    Worker.countDocuments(filter),
    Worker.find(filter)
      .sort(WORKER_SORTS[opts.sort])
      .skip((opts.page - 1) * opts.limit)
      .limit(opts.limit)
      .select(LIST_FIELDS)
      .lean(),
  ]);

  const counts = rows.length
    ? await Application.aggregate([
        { $match: { worker: { $in: rows.map((w) => w._id) } } },
        { $group: { _id: "$worker", count: { $sum: 1 } } },
      ])
    : [];
  const countById = new Map(counts.map((c) => [String(c._id), c.count]));

  return {
    workers: rows.map((w) => shapeListItem(w, countById.get(String(w._id)) || 0)),
    pagination: {
      page: opts.page,
      limit: opts.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / opts.limit)),
    },
  };
}

export async function getWorkerDetail(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Worker not found");
  const worker = await Worker.findById(id).select(DETAIL_FIELDS).lean();
  if (!worker) throw new HttpError(404, "Worker not found");

  const [byStatus, history] = await Promise.all([
    Application.aggregate([
      { $match: { worker: worker._id } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Application.find({ worker: worker._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(HISTORY_LIMIT)
      .select("job status rating review ratedAt completedAt createdAt")
      .populate({ path: "job", select: "jobTitle companyName location salary salaryUnit" })
      .lean(),
  ]);

  const statusCounts = Object.fromEntries(byStatus.map((s) => [s._id, s.count]));
  const total = byStatus.reduce((sum, s) => sum + s.count, 0);

  return {
    worker: {
      id: String(worker._id),
      name: worker.name || "",
      phone: worker.phone || "",
      gender: worker.gender || "",
      location: worker.location || "",
      about: worker.about || "",
      skills: splitSkills(worker.skills),
      experienceYears: worker.experienceYears ?? null,
      experienceDetails: worker.experienceDetails || "",
      serviceAreas: worker.serviceAreas || [],
      availability: shapeAvailability(worker.availability),
      rating: worker.rating || 0,
      totalReviews: worker.totalReviews || 0,
      createdAt: worker.createdAt,
      updatedAt: worker.updatedAt,
    },
    stats: {
      totalApplications: total,
      activeWork: ACTIVE_WORK_STATUSES.reduce((n, s) => n + (statusCounts[s] || 0), 0),
      completedWork: statusCounts.completed || 0,
      byStatus: statusCounts,
    },
    applications: history.map((a: any) => ({
      id: String(a._id),
      jobId: a.job ? String(a.job._id) : null,
      jobTitle: pickLang(a.job?.jobTitle),
      companyName: a.job?.companyName || "",
      location: pickLang(a.job?.location),
      salary: a.job?.salary ?? null,
      salaryUnit: a.job?.salaryUnit || null,
      status: a.status,
      rating: a.rating ?? null,
      review: a.review || "",
      appliedAt: a.createdAt,
      completedAt: a.completedAt || null,
    })),
    historyTruncated: total > HISTORY_LIMIT,
  };
}
