// Pure helpers for the admin job list (no database access or Mongoose import, so they are unit-testable).
import { JOB_STATUSES, JOB_TYPES } from "../constants/jobRules.js";
import { escapeRegex } from "./adminWorkerQuery.js";
import { parseDay } from "./adminEmployerQuery.js";

export const JOB_PAGE_DEFAULT = 20;
export const JOB_PAGE_MAX = 50;

export const JOB_SORTS = Object.freeze({
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  salary_high: { salary: -1, _id: -1 },
  salary_low: { salary: 1, _id: 1 },
  title: { "jobTitle.en": 1, _id: 1 },
});

const text = (value, max = 80) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

function int(value, { min, max }) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/** Normalises raw query-string values into a safe, bounded set of list options. */
export function parseJobListQuery(query: any = {}) {
  const employerId =
    typeof query.employerId === "string" && /^[a-f\d]{24}$/i.test(query.employerId)
      ? query.employerId
      : "";
  return {
    page: int(query.page, { min: 1, max: 100000 }) ?? 1,
    limit: int(query.limit, { min: 1, max: JOB_PAGE_MAX }) ?? JOB_PAGE_DEFAULT,
    search: text(query.search, 60),
    status: JOB_STATUSES.includes(query.status) ? query.status : "",
    jobType: JOB_TYPES.includes(query.jobType) ? query.jobType : "",
    category: text(query.category, 60),
    employerId,
    postedFrom: parseDay(query.postedFrom),
    postedTo: parseDay(query.postedTo),
    sort: Object.hasOwn(JOB_SORTS, query.sort) ? query.sort : "newest",
  };
}

/**
 * Builds the MongoDB filter. `employerIdsMatchingSearch` are employers whose company name or
 * email matches the search text (resolved by the service) so that searching by employer works.
 */
export function buildJobFilter(opts, employerIdsMatchingSearch = []) {
  const and = [];
  if (opts.search) {
    const rx = new RegExp(escapeRegex(opts.search), "i");
    const or = [
      { "jobTitle.en": rx },
      { "jobTitle.hi": rx },
      { "jobTitle.mr": rx },
      { "location.en": rx },
      { "skills.en": rx },
      { companyName: rx },
      { category: rx },
      { city: rx },
    ];
    if (employerIdsMatchingSearch.length) or.push(({ employer: { $in: employerIdsMatchingSearch } } as any));
    and.push({ $or: or });
  }
  if (opts.status) and.push({ status: opts.status });
  if (opts.jobType) and.push({ jobType: opts.jobType });
  if (opts.category)
    and.push({ category: new RegExp(`^${escapeRegex(opts.category)}$`, "i") });
  if (opts.employerId) and.push({ employer: opts.employerId }); // Mongoose casts the id string in find/count
  if (opts.postedFrom)
    and.push({ createdAt: { $gte: new Date(`${opts.postedFrom}T00:00:00.000Z`) } });
  if (opts.postedTo)
    and.push({ createdAt: { $lte: new Date(`${opts.postedTo}T23:59:59.999Z`) } });
  return and.length ? { $and: and } : {};
}

const pickLang = (field) => field?.en || field?.hi || field?.mr || "";

/** "Plumbing, Welding" -> ["Plumbing", "Welding"] (skills are stored as one text field). */
export const splitSkills = (value) =>
  String(value || "")
    .split(/[,\n;]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);

const vacanciesOf = (job) =>
  Number.isInteger(job.vacancies) && job.vacancies > 0 ? job.vacancies : 1;
const filledOf = (job) =>
  Number.isInteger(job.filledPositions) && job.filledPositions > 0 ? job.filledPositions : 0;

function employerSummary(job) {
  const e = job.employer && typeof job.employer === "object" && job.employer._id ? job.employer : null;
  return {
    id: e ? String(e._id) : job.employer ? String(job.employer) : null,
    companyName: e?.companyName || job.companyName || "",
    email: e?.email || "",
  };
}

/** One row of the admin job list. Never includes photo bytes or contact numbers. */
export function shapeJobListItem(job, applicationCount = 0) {
  const vacancies = vacanciesOf(job);
  const filled = Math.min(filledOf(job), vacancies);
  const employer = employerSummary(job);
  return {
    id: String(job._id),
    title: pickLang(job.jobTitle),
    companyName: job.companyName || employer.companyName,
    employer: { id: employer.id, companyName: employer.companyName },
    category: job.category || "",
    location: pickLang(job.location),
    city: job.city || "",
    salary: job.salary ?? null,
    salaryUnit: job.salaryUnit || null,
    jobType: job.jobType || null,
    vacancies,
    filledPositions: filled,
    status: job.status,
    isUrgent: !!job.isUrgent,
    applicationCount,
    createdAt: job.createdAt,
  };
}

/** Full admin job detail (read-only view of the stored job). */
export function shapeJobDetail(job, { employer, employerJobCount = 0, stats }) {
  const vacancies = vacanciesOf(job);
  const filled = Math.min(filledOf(job), vacancies);
  const skills = pickLang(job.skills);
  const hasPoint = Number.isFinite(job.latitude) && Number.isFinite(job.longitude);
  return {
    job: {
      id: String(job._id),
      title: pickLang(job.jobTitle),
      description: pickLang(job.description),
      summary: job.summary || "",
      category: job.category || "",
      skills,
      skillList: splitSkills(skills),
      jobType: job.jobType || null,
      experience: job.experience || "",
      isUrgent: !!job.isUrgent,
      photoCount: job.photoCount || 0,
      location: {
        label: pickLang(job.location),
        addressLine: job.addressLine || "",
        city: job.city || "",
        state: job.state || "",
        postalCode: job.postalCode || "",
        latitude: hasPoint ? job.latitude : null,
        longitude: hasPoint ? job.longitude : null,
      },
      pay: {
        salary: job.salary ?? null,
        salaryUnit: job.salaryUnit || null,
        paymentMethod: job.paymentMethod || "",
        paymentDetails: job.paymentDetails || "",
        overtimeRate: job.overtimeRate || 0,
      },
      schedule: {
        startDate: job.startDate || null,
        shift: job.shift || null,
        workSchedule: job.workSchedule || "",
        duration: job.duration || "",
      },
      positions: {
        vacancies,
        filled,
        available: Math.max(0, vacancies - filled),
      },
      contactInfo: job.contactInfo || "",
      workInstructions: job.workInstructions || "",
      gateNote: job.gateNote || "",
      perks: Array.isArray(job.perkItems) ? job.perkItems : [],
      lifecycle: {
        status: job.status,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        closedAt: job.closedAt || null,
        completedAt: job.completedAt || null,
        revision: job.revision || 0,
      },
    },
    employer: {
      id: employer ? String(employer._id) : null,
      companyName: employer?.companyName || job.companyName || "",
      email: employer?.email || "",
      registeredAt: employer?.createdAt || null,
      totalJobs: employerJobCount,
      exists: !!employer,
    },
    applications: stats,
  };
}
