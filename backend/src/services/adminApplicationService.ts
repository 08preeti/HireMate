import mongoose from "mongoose";
import Application from "../models/Application.js";
import Job from "../models/Job.js";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import { HttpError } from "../utils/httpError.js";
import { escapeRegex } from "../utils/adminWorkerQuery.js";
import {
  APPLICATION_SORTS,
  buildApplicationFilter,
  jobSearchFilter,
  parseApplicationListQuery,
  shapeApplicationDetail,
  shapeApplicationListItem,
} from "../utils/adminApplicationQuery.js";

// READ-ONLY. Nothing in this file creates, updates or deletes a document.
// Credentials, one-time codes, photo bytes and live GPS positions are never selected.
const WORKER_LIST_FIELDS = "name";
const EMPLOYER_LIST_FIELDS = "companyName";
const JOB_LIST_FIELDS = "jobTitle companyName";
const WORKER_DETAIL_FIELDS =
  "name phone skills location gender rating totalReviews experienceYears createdAt";
const EMPLOYER_DETAIL_FIELDS = "companyName email createdAt";
const JOB_DETAIL_FIELDS =
  "jobTitle companyName category location city salary salaryUnit jobType startDate vacancies filledPositions status createdAt";
const APPLICATION_LIST_FIELDS =
  "job employer worker applicantName status rating employerRating completedAt createdAt updatedAt";
const APPLICATION_DETAIL_FIELDS =
  "-liveLocation"; // everything except the live GPS position

const RESOLVE_LIMIT = 200;
const mapById = (docs) => new Map(docs.map((d) => [String(d._id), d]));

/** Ids of workers / employers / jobs whose own fields match the search text. */
async function resolveSearchIds(search) {
  if (!search || /^[a-f\d]{24}$/i.test(search)) return {};
  const rx = new RegExp(escapeRegex(search), "i");
  const [workers, employers, jobs] = await Promise.all([
    Worker.find({ $or: [{ name: rx }, { phone: rx }] }).select("_id").limit(RESOLVE_LIMIT).lean(),
    (Employer as any).find({ $or: [{ companyName: rx }, { email: rx }] }).select("_id").limit(RESOLVE_LIMIT).lean(),
    Job.find(jobSearchFilter(search)).select("_id").limit(RESOLVE_LIMIT).lean(),
  ]);
  return {
    workerIds: workers.map((d) => d._id),
    employerIds: employers.map((d) => d._id),
    jobIds: jobs.map((d) => d._id),
  };
}

export async function listApplications(rawQuery) {
  const opts = parseApplicationListQuery(rawQuery);
  const filter = buildApplicationFilter(opts, await resolveSearchIds(opts.search));

  const [total, rows] = await Promise.all([
    Application.countDocuments(filter),
    Application.find(filter)
      .sort(APPLICATION_SORTS[opts.sort])
      .skip((opts.page - 1) * opts.limit)
      .limit(opts.limit)
      .select(APPLICATION_LIST_FIELDS)
      .lean(),
  ]);

  // Related records are fetched by id (not populate) so a deleted worker/job/employer
  // never hides the application itself.
  const ids = (key) => [...new Set(rows.map((r) => r[key]).filter(Boolean).map(String))];
  const [jobs, workers, employers] = rows.length
    ? await Promise.all([
        Job.find({ _id: { $in: ids("job") } }).select(JOB_LIST_FIELDS).lean(),
        Worker.find({ _id: { $in: ids("worker") } }).select(WORKER_LIST_FIELDS).lean(),
        (Employer as any).find({ _id: { $in: ids("employer") } }).select(EMPLOYER_LIST_FIELDS).lean(),
      ])
    : [[], [], []];
  const jobById = mapById(jobs);
  const workerById = mapById(workers);
  const employerById = mapById(employers);

  return {
    applications: rows.map((a) =>
      shapeApplicationListItem(a, {
        job: jobById.get(String(a.job)),
        worker: workerById.get(String(a.worker)),
        employer: employerById.get(String(a.employer)),
      }),
    ),
    pagination: {
      page: opts.page,
      limit: opts.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / opts.limit)),
    },
  };
}

export async function getApplicationDetail(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Application not found");
  const app = await Application.findById(id).select(APPLICATION_DETAIL_FIELDS).lean();
  if (!app) throw new HttpError(404, "Application not found");

  const [job, worker, employer] = await Promise.all([
    Job.findById(app.job).select(JOB_DETAIL_FIELDS).lean(),
    app.worker ? Worker.findById(app.worker).select(WORKER_DETAIL_FIELDS).lean() : null,
    (Employer as any).findById(app.employer).select(EMPLOYER_DETAIL_FIELDS).lean(),
  ]);
  return shapeApplicationDetail(app, { job, worker, employer });
}
