import mongoose from "mongoose";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import { ACTIVE_WORK_STATUSES } from "../constants/workRules.js";
import { HttpError } from "../utils/httpError.js";
import {
  EMPLOYER_SORTS,
  buildEmployerFilter,
  parseEmployerListQuery,
} from "../utils/adminEmployerQuery.js";

export const SECTION_LIMIT = 50;
export const REVIEW_LIMIT = 20;

// The password hash is never selected.
const LIST_FIELDS = "companyName email createdAt";
const DETAIL_FIELDS = "companyName email createdAt updatedAt";

const pickLang = (field) => field?.en || field?.hi || field?.mr || "";
const newest = { createdAt: -1, _id: -1 };

export async function listEmployers(rawQuery) {
  const opts = parseEmployerListQuery(rawQuery);
  const employersWithJobs = opts.jobActivity
    ? await Job.distinct("employer")
    : [];
  const filter = buildEmployerFilter(opts, employersWithJobs);

  const [total, rows] = await Promise.all([
    Employer.countDocuments(filter),
    (Employer as any).find(filter)
      .sort(EMPLOYER_SORTS[opts.sort])
      .skip((opts.page - 1) * opts.limit)
      .limit(opts.limit)
      .select(LIST_FIELDS)
      .lean(),
  ]);

  const ids = rows.map((e) => e._id);
  const [jobCounts, appCounts] = ids.length
    ? await Promise.all([
        Job.aggregate([
          { $match: { employer: { $in: ids } } },
          {
            $group: {
              _id: "$employer",
              total: { $sum: 1 },
              active: {
                $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] },
              },
            },
          },
        ]),
        Application.aggregate([
          { $match: { employer: { $in: ids } } },
          {
            $group: {
              _id: "$employer",
              total: { $sum: 1 },
              completed: {
                $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
              },
            },
          },
        ]),
      ])
    : [[], []];
  const jobsBy = new Map(jobCounts.map((j) => [String(j._id), j]));
  const appsBy = new Map(appCounts.map((a) => [String(a._id), a]));

  return {
    employers: rows.map((e) => {
      const jobs = jobsBy.get(String(e._id));
      const apps = appsBy.get(String(e._id));
      return {
        id: String(e._id),
        companyName: e.companyName || "",
        email: e.email || "",
        jobCount: jobs?.total || 0,
        activeJobs: jobs?.active || 0,
        applicationCount: apps?.total || 0,
        completedWork: apps?.completed || 0,
        createdAt: e.createdAt,
      };
    }),
    pagination: {
      page: opts.page,
      limit: opts.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / opts.limit)),
    },
  };
}

export async function getEmployerDetail(id) {
  if (!mongoose.isValidObjectId(id))
    throw new HttpError(404, "Employer not found");
  const employer = await (Employer as any).findById(id).select(DETAIL_FIELDS).lean();
  if (!employer) throw new HttpError(404, "Employer not found");
  const ref = employer._id;

  const [
    jobsByStatus,
    appsByStatus,
    ratingAgg,
    contactInfos,
    cities,
    jobs,
    applications,
    completed,
    reviews,
  ] = await Promise.all([
    Job.aggregate([
      { $match: { employer: ref } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Application.aggregate([
      { $match: { employer: ref } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Application.aggregate([
      { $match: { employer: ref, employerRating: { $gt: 0 } } },
      {
        $group: {
          _id: null,
          average: { $avg: "$employerRating" },
          count: { $sum: 1 },
        },
      },
    ]),
    Job.distinct("contactInfo", { employer: ref, contactInfo: { $ne: "" } }),
    Job.distinct("city", { employer: ref, city: { $ne: "" } }),
    Job.find({ employer: ref })
      .sort((newest as any))
      .limit(SECTION_LIMIT)
      .select(
        "jobTitle location salary salaryUnit status vacancies filledPositions createdAt",
      )
      .lean(),
    Application.find({ employer: ref })
      .sort((newest as any))
      .limit(SECTION_LIMIT)
      .select("job worker applicantName status createdAt")
      .populate({ path: "job", select: "jobTitle" })
      .populate({ path: "worker", select: "name" })
      .lean(),
    Application.find({ employer: ref, status: "completed" })
      .sort({ completedAt: -1, _id: -1 })
      .limit(SECTION_LIMIT)
      .select("job worker applicantName completedAt rating employerRating")
      .populate({ path: "job", select: "jobTitle" })
      .populate({ path: "worker", select: "name" })
      .lean(),
    Application.find({ employer: ref, employerRating: { $gt: 0 } })
      .sort({ employerRatedAt: -1, _id: -1 })
      .limit(REVIEW_LIMIT)
      .select(
        "job worker applicantName employerRating employerReview employerRatedAt",
      )
      .populate({ path: "job", select: "jobTitle" })
      .populate({ path: "worker", select: "name" })
      .lean(),
  ]);

  const jobStatus = Object.fromEntries(
    jobsByStatus.map((s) => [s._id, s.count]),
  );
  const appStatus = Object.fromEntries(
    appsByStatus.map((s) => [s._id, s.count]),
  );
  const sum = (obj) => Object.values(obj).reduce((n, v) => (n as any) + (v as any), 0);

  const jobIds = jobs.map((j) => j._id);
  const perJob = jobIds.length
    ? await Application.aggregate([
        { $match: { job: { $in: jobIds } } },
        { $group: { _id: "$job", count: { $sum: 1 } } },
      ])
    : [];
  const appsPerJob = new Map(perJob.map((p) => [String(p._id), p.count]));

  const workerName = (a) => a.worker?.name || a.applicantName || "";
  const rating = ratingAgg[0];

  return {
    employer: {
      id: String(ref),
      companyName: employer.companyName || "",
      email: employer.email || "",
      contactInfos: contactInfos.slice(0, 5),
      cities: cities.slice(0, 10),
      registeredAt: employer.createdAt,
      updatedAt: employer.updatedAt,
    },
    stats: {
      totalJobs: sum(jobStatus),
      jobsByStatus: jobStatus,
      totalApplications: sum(appStatus),
      applicationsByStatus: appStatus,
      activeWork: ACTIVE_WORK_STATUSES.reduce(
        (n, s) => n + (appStatus[s] || 0),
        0,
      ),
      completedWork: appStatus.completed || 0,
      rating: {
        average: rating ? Math.round(rating.average * 10) / 10 : 0,
        count: rating?.count || 0,
      },
    },
    jobs: jobs.map((j) => ({
      id: String(j._id),
      title: pickLang(j.jobTitle),
      location: pickLang(j.location),
      salary: j.salary ?? null,
      salaryUnit: j.salaryUnit || null,
      status: j.status,
      vacancies: j.vacancies ?? 1,
      filledPositions: j.filledPositions ?? 0,
      applicationCount: appsPerJob.get(String(j._id)) || 0,
      createdAt: j.createdAt,
    })),
    applications: applications.map((a: any) => ({
      id: String(a._id),
      workerId: a.worker ? String(a.worker._id) : null,
      workerName: workerName(a),
      jobTitle: pickLang(a.job?.jobTitle),
      status: a.status,
      appliedAt: a.createdAt,
    })),
    completedWork: completed.map((a: any) => ({
      id: String(a._id),
      workerId: a.worker ? String(a.worker._id) : null,
      workerName: workerName(a),
      jobTitle: pickLang(a.job?.jobTitle),
      completedAt: a.completedAt || null,
      workerRating: a.rating ?? null,
      employerRating: a.employerRating ?? null,
    })),
    reviews: reviews.map((a: any) => ({
      id: String(a._id),
      workerName: workerName(a),
      jobTitle: pickLang(a.job?.jobTitle),
      rating: a.employerRating,
      review: a.employerReview || "",
      ratedAt: a.employerRatedAt || null,
    })),
    truncated: {
      jobs: (sum(jobStatus) as any) > (SECTION_LIMIT as any),
      applications: (sum(appStatus) as any) > (SECTION_LIMIT as any),
      completedWork: (appStatus.completed || 0) > SECTION_LIMIT,
    },
  };
}
