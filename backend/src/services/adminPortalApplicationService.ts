import mongoose from "mongoose";
import Application from "../models/Application.js";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import { HttpError } from "../utils/httpError.js";
import {
  APPLICATION_STATUS_DB_FILTERS,
  WORK_STATUS_DB_FILTERS,
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
  parseDateRange,
} from "../utils/adminPortalUtils.js";
import { applicationSummary, workRecord } from "./adminPortalShapers.js";

const RESOLVE_LIMIT = 200;
const mapById = (docs) => new Map(docs.map((doc) => [String(doc._id), doc]));

async function resolveSearchIds(search) {
  if (!search) return null;
  if (/^[a-f\d]{24}$/i.test(search)) return null;
  const rx = new RegExp(escapeRegex(search), "i");
  const [workers, employers, jobs] = await Promise.all([
    Worker.find({ $or: [{ name: rx }, { email: rx }, { phone: rx }] })
      .select("_id")
      .limit(RESOLVE_LIMIT)
      .lean(),
    (Employer as any)
      .find({ $or: [{ companyName: rx }, { email: rx }] })
      .select("_id")
      .limit(RESOLVE_LIMIT)
      .lean(),
    Job.find({
      $or: [
        { "jobTitle.en": rx },
        { "jobTitle.hi": rx },
        { "jobTitle.mr": rx },
        { category: rx },
      ],
    })
      .select("_id")
      .limit(RESOLVE_LIMIT)
      .lean(),
  ]);
  return {
    workerIds: workers.map((doc) => doc._id),
    employerIds: employers.map((doc) => doc._id),
    jobIds: jobs.map((doc) => doc._id),
  };
}

async function loadReferences(rows) {
  const ids = (key) => [
    ...new Set(
      rows
        .map((row) => row[key])
        .filter(Boolean)
        .map(String),
    ),
  ];
  const [workers, employers, jobs] = rows.length
    ? await Promise.all([
        Worker.find({ _id: { $in: ids("worker") } })
          .select("-otp -otpExpires -otpAttempts -verificationHistory")
          .lean(),
        (Employer as any)
          .find({ _id: { $in: ids("employer") } })
          .select("-password -photo -verificationHistory")
          .lean(),
        Job.find({ _id: { $in: ids("job") } }).lean(),
      ])
    : [[], [], []];
  return {
    workerById: mapById(workers),
    employerById: mapById(employers),
    jobById: mapById(jobs),
  };
}

export async function listApplications(rawQuery: any = {}) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const filter: any = {};

  if (rawQuery.status && APPLICATION_STATUS_DB_FILTERS[rawQuery.status]) {
    filter.status = { $in: APPLICATION_STATUS_DB_FILTERS[rawQuery.status] };
  }
  if (rawQuery.workStatus && WORK_STATUS_DB_FILTERS[rawQuery.workStatus]) {
    filter.status = {
      $in: [
        ...(filter.status?.$in || []),
        ...WORK_STATUS_DB_FILTERS[rawQuery.workStatus],
      ],
    };
    if (!filter.status.$in.length) filter.status = { $in: ["__none__"] };
  }
  if (rawQuery.from || rawQuery.to) {
    const range = parseDateRange(rawQuery.from, rawQuery.to, 30);
    if (range.error) throw new HttpError(400, range.error);
    filter.createdAt = { $gte: range.start, $lte: range.end };
  }

  const search = cleanText(rawQuery.search);
  if (search) {
    const resolved = await resolveSearchIds(search);
    if (resolved) {
      filter.$or = [
        { worker: { $in: resolved.workerIds } },
        { employer: { $in: resolved.employerIds } },
        { job: { $in: resolved.jobIds } },
      ];
    } else {
      filter._id = search;
    }
  }

  const [rows, total] = await Promise.all([
    Application.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Application.countDocuments(filter),
  ]);
  const refs = await loadReferences(rows);

  return paginated(
    rows.map((application) =>
      applicationSummary(application, {
        worker: refs.workerById.get(String(application.worker)),
        employer: refs.employerById.get(String(application.employer)),
        job: refs.jobById.get(String(application.job)),
      }),
    ),
    total,
    page,
    limit,
  );
}

export async function getApplicationDetail(id) {
  if (!mongoose.isValidObjectId(id))
    throw new HttpError(404, "Application not found");
  const application = await Application.findById(id)
    .select("-liveLocation")
    .lean();
  if (!application) throw new HttpError(404, "Application not found");
  const { workerById, employerById, jobById } = await loadReferences([
    application,
  ]);
  return applicationSummary(application, {
    worker: workerById.get(String(application.worker)),
    employer: employerById.get(String(application.employer)),
    job: jobById.get(String(application.job)),
  });
}

export async function listWork(rawQuery: any = {}) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const statuses =
    rawQuery.status && WORK_STATUS_DB_FILTERS[rawQuery.status]
      ? WORK_STATUS_DB_FILTERS[rawQuery.status]
      : ["confirmed", "on_the_way", "arrived", "completed", "cancelled"];
  const filter: any = { status: { $in: statuses } };

  const search = cleanText(rawQuery.search);
  if (search) {
    const resolved = await resolveSearchIds(search);
    if (resolved) {
      filter.$or = [
        { worker: { $in: resolved.workerIds } },
        { employer: { $in: resolved.employerIds } },
        { job: { $in: resolved.jobIds } },
      ];
    }
  }

  const [rows, total] = await Promise.all([
    Application.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Application.countDocuments(filter),
  ]);
  const refs = await loadReferences(rows);

  return paginated(
    rows.map((application) =>
      workRecord(application, {
        worker: refs.workerById.get(String(application.worker)),
        employer: refs.employerById.get(String(application.employer)),
        job: refs.jobById.get(String(application.job)),
      }),
    ),
    total,
    page,
    limit,
  );
}

export async function getWorkDetail(id) {
  if (!mongoose.isValidObjectId(id))
    throw new HttpError(404, "Work record not found");
  const application = await Application.findById(id)
    .select("-liveLocation")
    .lean();
  if (!application) throw new HttpError(404, "Work record not found");
  if (
    !["confirmed", "on_the_way", "arrived", "completed", "cancelled"].includes(
      application.status,
    )
  )
    throw new HttpError(404, "Work has not started for this application");
  const { workerById, employerById, jobById } = await loadReferences([
    application,
  ]);
  return workRecord(application, {
    worker: workerById.get(String(application.worker)),
    employer: employerById.get(String(application.employer)),
    job: jobById.get(String(application.job)),
  });
}
