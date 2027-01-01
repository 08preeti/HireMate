import mongoose from "mongoose";
import Worker from "../models/Worker.js";
import Application from "../models/Application.js";
import Job from "../models/Job.js";
import Employer from "../models/Employer.js";
import { HttpError } from "../utils/httpError.js";
import {
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
  splitSkills,
  toInt,
} from "../utils/adminPortalUtils.js";
import { jobRef } from "./adminPortalShapers.js";
import { applicationSummary, workerSummary } from "./adminPortalShapers.js";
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
  rating: { rating: -1, totalReviews: -1, _id: -1 },
  name: { name: 1, _id: 1 },
};

const mapById = (docs) => new Map(docs.map((doc) => [String(doc._id), doc]));

/** Shared by the list endpoint and the CSV export so both always apply identical filters. */
export function buildWorkerFilter(rawQuery: any = {}) {
  const filter: any = {};
  if (rawQuery.status === "suspended") filter.status = "suspended";
  else if (rawQuery.status === "active") filter.status = { $ne: "suspended" };
  if (
    ["pending", "more_info_requested", "rejected"].includes(
      rawQuery.verificationStatus,
    )
  ) {
    filter.verificationStatus = rawQuery.verificationStatus;
  } else if (rawQuery.verificationStatus === "approved") {
    filter.$and = [
      ...(filter.$and || []),
      {
        $or: [
          { verificationStatus: "approved" },
          { verificationStatus: { $exists: false } },
          { verificationStatus: null },
        ],
      },
    ];
  }
  if (rawQuery.availability === "available")
    filter["availability.isAvailable"] = { $ne: false };
  if (rawQuery.availability === "unavailable")
    filter["availability.isAvailable"] = false;
  if (rawQuery.availability === "busy") filter._id = null; // no stored "busy" flag
  const skill = cleanText(rawQuery.skill, 100);
  if (skill) filter.skills = new RegExp(`^${escapeRegex(skill)}$`, "i");
  const location = cleanText(rawQuery.location, 100);
  if (location) {
    const rx = new RegExp(`^${escapeRegex(location)}$`, "i");
    filter.$or = [{ city: rx }, { location: rx }];
  }
  const min = toInt(rawQuery.experienceMin, null, { min: 0, max: 60 });
  const max = toInt(rawQuery.experienceMax, null, { min: 0, max: 60 });
  if (min !== null || max !== null) {
    filter.experienceYears = {
      ...(min !== null ? { $gte: min } : {}),
      ...(max !== null ? { $lte: max } : {}),
    };
  }
  const search = cleanText(rawQuery.search);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$and = [
      ...(filter.$and || []),
      {
        $or: [
          { name: rx },
          { email: rx },
          { phone: rx },
          { city: rx },
          { location: rx },
          { skills: rx },
        ],
      },
    ];
  }
  return filter;
}

export const WORKER_SORTS = SORTS;

export async function listWorkers(rawQuery: any = {}) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const filter = buildWorkerFilter(rawQuery);

  const sort = SORTS[rawQuery.sort] || SORTS.newest;
  const [rows, total] = await Promise.all([
    Worker.find(filter)
      .select("-otp -otpExpires -otpAttempts -verificationHistory")
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Worker.countDocuments(filter),
  ]);

  const completedCounts = rows.length
    ? await Application.aggregate([
        {
          $match: {
            worker: { $in: rows.map((w) => w._id) },
            status: "completed",
          },
        },
        { $group: { _id: "$worker", count: { $sum: 1 } } },
      ])
    : [];
  const completedById = new Map(
    completedCounts.map((row) => [String(row._id), row.count]),
  );

  return paginated(
    rows.map((worker) => ({
      ...workerSummary({
        ...worker,
        completedJobs: completedById.get(String(worker._id)) || 0,
      }),
    })),
    total,
    page,
    limit,
  );
}

export async function getWorkerDetail(id) {
  if (!mongoose.isValidObjectId(id))
    throw new HttpError(404, "Worker not found");
  const worker = await Worker.findById(id).lean();
  if (!worker) throw new HttpError(404, "Worker not found");

  const applications = await Application.find({ worker: worker._id })
    .sort({ createdAt: -1, _id: -1 })
    .limit(50)
    .lean();

  const jobIds = [
    ...new Set(
      applications
        .map((a) => a.job)
        .filter(Boolean)
        .map(String),
    ),
  ];
  const employerIds = [
    ...new Set(
      applications
        .map((a) => a.employer)
        .filter(Boolean)
        .map(String),
    ),
  ];
  const [jobs, employers, statusCounts, completed] = await Promise.all([
    jobIds.length ? Job.find({ _id: { $in: jobIds } }).lean() : [],
    employerIds.length
      ? (Employer as any).find({ _id: { $in: employerIds } }).lean()
      : [],
    Application.aggregate([
      { $match: { worker: worker._id } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Application.countDocuments({ worker: worker._id, status: "completed" }),
  ]);
  const jobById = mapById(jobs);
  const employerById = mapById(employers);

  const stats = Object.fromEntries(
    statusCounts.map((row) => [row._id, row.count]),
  );
  const detailed = workerSummary({ ...worker, completedJobs: completed });

  const [reports, strikes, reportingActivity, docs] = await Promise.all([
    reportsAgainstAccount("worker", worker._id),
    strikesForAccount("worker", worker._id),
    reporterStandingForAccount("worker", worker._id),
    listVerificationDocuments("worker", worker._id, { forAdmin: true }),
  ]);
  const verification = await buildVerificationSummary("worker", worker, docs, {
    forAdmin: true,
  });

  return {
    ...detailed,
    experienceDetails: worker.experienceDetails || "",
    serviceAreas: Array.isArray(worker.serviceAreas) ? worker.serviceAreas : [],
    availability: worker.availability || {},
    suspendedUntil: worker.suspendedUntil || null,
    strikes,
    reportingActivity,
    reports,
    verification,
    applications: applications.map((application) =>
      applicationSummary(application, {
        worker,
        job: jobById.get(String(application.job)),
        employer: employerById.get(String(application.employer)),
      }),
    ),
    workHistory: applications
      .filter((application) =>
        [
          "confirmed",
          "on_the_way",
          "arrived",
          "completed",
          "cancelled",
        ].includes(application.status),
      )
      .slice(0, 25)
      .map((application) => ({
        id: String(application._id),
        workStatus: ["completed"].includes(application.status)
          ? "completed"
          : application.status === "cancelled"
            ? "cancelled"
            : "active",
        workStartedAt: application.workStartedAt || application.updatedAt,
        workCompletedAt: application.completedAt || null,
        appliedAt: application.createdAt,
        worker: {
          id: detailed.id,
          fullName: detailed.fullName,
          city: detailed.city,
        },
        employer: employerById.get(String(application.employer))
          ? {
              id: String(application.employer),
              companyName: (
                employerById.get(String(application.employer)) as any
              ).companyName,
              city:
                (employerById.get(String(application.employer)) as any).city ||
                "",
            }
          : null,
        job: jobById.get(String(application.job))
          ? {
              id: String(application.job),
              title: jobRef(jobById.get(String(application.job))).title,
              category:
                (jobById.get(String(application.job)) as any).category || "",
              location: jobRef(jobById.get(String(application.job))).location,
            }
          : null,
        readOnly: true,
      })),
    applicationStats: stats,
  };
}

export async function suspendWorker(req) {
  const worker = await Worker.findById(req.params.id);
  if (!worker) throw new HttpError(404, "Worker not found");
  if (worker.status === "suspended")
    throw new HttpError(409, "This worker is already suspended.");
  const reason = cleanText(req.body?.reason, 1000);
  if (reason.length < 5)
    throw new HttpError(400, "Provide a clear reason (at least 5 characters).");
  if (req.body?.confirmation !== true)
    throw new HttpError(400, "Confirm this action before continuing.");

  const duration = req.body?.duration || "permanent";
  const suspendedUntil = suspendedUntilFor(duration);
  const before = {
    status: worker.status || "active",
    suspensionReason: worker.suspensionReason || "",
  };

  worker.status = "suspended";
  worker.suspensionReason = reason;
  worker.suspendedAt = new Date();
  worker.suspendedUntil = suspendedUntil;
  worker.suspendedBy = req.admin?._id;
  await worker.save();

  await auditFromRequest(req, {
    action: "worker.suspended",
    module: "workers",
    targetType: "worker",
    targetId: worker._id,
    targetLabel: worker.name,
    details: { reason, duration, suspendedUntil },
    before,
    after: {
      status: worker.status,
      suspensionReason: worker.suspensionReason,
      suspendedAt: worker.suspendedAt,
    },
  });

  return { status: worker.status, suspendedUntil };
}

export async function reactivateWorker(req) {
  const worker = await Worker.findById(req.params.id);
  if (!worker) throw new HttpError(404, "Worker not found");
  if (worker.status === "active")
    throw new HttpError(409, "This worker is already active.");
  const previousReason = worker.suspensionReason;
  const before = {
    status: worker.status || "active",
    suspensionReason: worker.suspensionReason || "",
  };

  worker.status = "active";
  worker.suspensionReason = "";
  worker.suspendedAt = undefined;
  worker.suspendedUntil = undefined;
  worker.suspendedBy = undefined;
  await worker.save();

  await auditFromRequest(req, {
    action: "worker.reactivated",
    module: "workers",
    targetType: "worker",
    targetId: worker._id,
    targetLabel: worker.name,
    details: {
      reason: cleanText(req.body?.reason, 1000),
      previousSuspensionReason: previousReason,
    },
    before,
    after: {
      status: worker.status,
      suspensionReason: worker.suspensionReason || "",
    },
  });

  return { status: worker.status };
}

export const approveWorker = (req) => adminApproveProfile(req, "worker");
export const rejectWorker = (req) => adminRejectProfile(req, "worker");
export const requestWorkerVerificationInfo = (req) =>
  adminRequestMoreInfo(req, "worker");
export const getWorkerVerificationDocument = (req) =>
  streamVerificationDoc("worker", req.params.id, req.params.docId);
