import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import Job from "../models/Job.js";
import Application from "../models/Application.js";
import { HttpError } from "../utils/httpError.js";
import { toCsv } from "../utils/adminPortalUtils.js";
import { employerSummary, jobSummary, workerSummary } from "./adminPortalShapers.js";
import { buildWorkerFilter, WORKER_SORTS } from "./adminPortalWorkerService.js";
import { buildEmployerFilter, EMPLOYER_SORTS } from "./adminPortalEmployerService.js";
import { buildJobFilter, JOB_SORTS } from "./adminPortalJobService.js";
import { auditFromRequest } from "./adminAuditService.js";

// CSV exports for Workers / Employers / Jobs. They apply the same filters as the list screens,
// refuse oversized exports instead of silently truncating, never include password / OTP fields
// (the shapers only expose the portal's own safe fields) and run every cell through toCsv's
// CSV-injection protection.

export const EXPORT_MAX_ROWS = 10_000;

const yes = (value) => (value ? "Yes" : "No");

const WORKER_COLUMNS = [
  { label: "ID", value: (r) => r.id },
  { label: "Name", value: (r) => r.fullName },
  { label: "Phone", value: (r) => r.phone },
  { label: "Email", value: (r) => r.email },
  { label: "City", value: (r) => r.city },
  { label: "State", value: (r) => r.state },
  { label: "Skills", value: (r) => r.skills.join("; ") },
  { label: "Experience (years)", value: (r) => r.experienceYears },
  { label: "Availability", value: (r) => r.availability },
  { label: "Status", value: (r) => r.status },
  { label: "Rating", value: (r) => r.rating },
  { label: "Reviews", value: (r) => r.reviewCount },
  { label: "Completed jobs", value: (r) => r.completedJobs },
  { label: "Registered at", value: (r) => r.registeredAt },
  { label: "Suspension reason", value: (r) => r.suspensionReason },
];

const EMPLOYER_COLUMNS = [
  { label: "ID", value: (r) => r.id },
  { label: "Company", value: (r) => r.companyName },
  { label: "Contact name", value: (r) => r.contactName },
  { label: "Phone", value: (r) => r.phone },
  { label: "Email", value: (r) => r.email },
  { label: "Industry", value: (r) => r.industry },
  { label: "City", value: (r) => r.city },
  { label: "State", value: (r) => r.state },
  { label: "Verified", value: (r) => yes(r.verified) },
  { label: "Status", value: (r) => r.status },
  { label: "Rating", value: (r) => r.rating },
  { label: "Reviews", value: (r) => r.reviewCount },
  { label: "Jobs", value: (r) => r.jobCount },
  { label: "Applications", value: (r) => r.applicationCount },
  { label: "Registered at", value: (r) => r.registeredAt },
  { label: "Suspension reason", value: (r) => r.suspensionReason },
];

const JOB_COLUMNS = [
  { label: "ID", value: (r) => r.id },
  { label: "Title", value: (r) => r.title },
  { label: "Category", value: (r) => r.category },
  { label: "Location", value: (r) => r.location },
  { label: "Salary", value: (r) => r.salaryMin },
  { label: "Salary period", value: (r) => r.salaryPeriod },
  { label: "Job type", value: (r) => r.jobType },
  { label: "Vacancies", value: (r) => r.vacancies },
  { label: "Lifecycle status", value: (r) => r.lifecycleStatus },
  { label: "Moderation status", value: (r) => r.moderationStatus },
  { label: "Moderation reason", value: (r) => r.moderationReason },
  { label: "Employer", value: (r) => r.employer?.companyName || "" },
  { label: "Employer ID", value: (r) => r.employer?.id || "" },
  { label: "Applications", value: (r) => r.applicationCount },
  { label: "Posted at", value: (r) => r.postedAt },
];

async function assertExportable(Model, filter) {
  const total = await Model.countDocuments(filter);
  if (total > EXPORT_MAX_ROWS)
    throw new HttpError(
      413,
      `This export has ${total.toLocaleString("en-US")} rows; the limit is ${EXPORT_MAX_ROWS.toLocaleString("en-US")}. Narrow the filters and try again.`,
    );
  return total;
}

const countMap = (rows) => new Map(rows.map((row) => [String(row._id), row.count]));

async function exportWorkers(query) {
  const filter = buildWorkerFilter(query);
  await assertExportable(Worker, filter);
  const sort = WORKER_SORTS[query.sort] || WORKER_SORTS.newest;
  const rows = await Worker.find(filter).sort(sort).limit(EXPORT_MAX_ROWS).lean();
  const completed = rows.length
    ? countMap(
        await Application.aggregate([
          { $match: { worker: { $in: rows.map((w) => w._id) }, status: "completed" } },
          { $group: { _id: "$worker", count: { $sum: 1 } } },
        ]),
      )
    : new Map();
  const data = rows.map((w) => workerSummary({ ...w, completedJobs: completed.get(String(w._id)) || 0 }));
  return { rows: data, csv: toCsv(data, WORKER_COLUMNS) };
}

async function exportEmployers(query) {
  const filter = buildEmployerFilter(query);
  await assertExportable(Employer, filter);
  const sort = EMPLOYER_SORTS[query.sort] || EMPLOYER_SORTS.newest;
  const rows = await (Employer as any).find(filter).sort(sort).limit(EXPORT_MAX_ROWS).lean();
  const ids = rows.map((e) => e._id);
  const [jobs, apps] = ids.length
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
  const jobsById = countMap(jobs);
  const appsById = countMap(apps);
  const data = rows.map((e) => ({
    ...employerSummary(e),
    jobCount: jobsById.get(String(e._id)) || 0,
    applicationCount: appsById.get(String(e._id)) || 0,
  }));
  return { rows: data, csv: toCsv(data, EMPLOYER_COLUMNS) };
}

async function exportJobs(query) {
  const filter = buildJobFilter(query);
  await assertExportable(Job, filter);
  const sort = JOB_SORTS[query.sort] || JOB_SORTS.newest;
  const rows = await Job.find(filter).sort(sort).limit(EXPORT_MAX_ROWS).lean();
  const employerIds = [...new Set(rows.map((j) => j.employer).filter(Boolean).map(String))];
  const [employers, apps] = await Promise.all([
    employerIds.length ? (Employer as any).find({ _id: { $in: employerIds } }).lean() : [],
    rows.length
      ? Application.aggregate([
          { $match: { job: { $in: rows.map((j) => j._id) } } },
          { $group: { _id: "$job", count: { $sum: 1 } } },
        ])
      : [],
  ]);
  const employerById = new Map(employers.map((e) => [String(e._id), e]));
  const appsById = countMap(apps);
  const data = rows.map((job) =>
    jobSummary(job, ({
      employer: employerById.get(String(job.employer)),
      applicationCount: appsById.get(String(job._id)) || 0,
    } as any)),
  );
  return { rows: data, csv: toCsv(data, JOB_COLUMNS) };
}

const EXPORTERS = { workers: exportWorkers, employers: exportEmployers, jobs: exportJobs };

/** Builds the CSV for one entity and records who exported what (with the filters used). */
export async function exportCsv(req, entity) {
  const exporter = EXPORTERS[entity];
  if (!exporter) throw new HttpError(404, "Unknown export.");
  const query = req.query || {};
  const { rows, csv } = await exporter(query);

  // Only plain string filters are logged (never nested objects from a crafted query string).
  const filters = Object.fromEntries(
    Object.entries(query)
      .filter(([key, value]) => typeof value === "string" && !["page", "limit"].includes(key))
      .map(([key, value]: any) => [key, value.slice(0, 200)]),
  );
  await auditFromRequest(req, {
    action: `${entity}.exported`,
    module: entity,
    targetType: entity,
    targetLabel: `${rows.length} ${entity}`,
    details: { rowCount: rows.length, filters },
  });

  return {
    csv,
    filename: `hiremate-${entity}-${new Date().toISOString().slice(0, 10)}.csv`,
    rowCount: rows.length,
  };
}
