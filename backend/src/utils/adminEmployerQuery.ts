// Pure helpers for the admin employer list (no database access, so they are unit-testable).
import { escapeRegex } from "./adminWorkerQuery.js";

export const EMPLOYER_PAGE_DEFAULT = 20;
export const EMPLOYER_PAGE_MAX = 50;

export const EMPLOYER_SORTS = Object.freeze({
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  name: { companyName: 1, _id: 1 },
  email: { email: 1, _id: 1 },
});

export const JOB_ACTIVITY_FILTERS = ["with_jobs", "no_jobs"];

const text = (value, max = 80) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

function int(value, { min, max }) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/** Accepts only a real calendar date written YYYY-MM-DD; returns it or "". */
export function parseDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? "" : value;
}

export function parseEmployerListQuery(query: any = {}) {
  return {
    page: int(query.page, { min: 1, max: 100000 }) ?? 1,
    limit: int(query.limit, { min: 1, max: EMPLOYER_PAGE_MAX }) ?? EMPLOYER_PAGE_DEFAULT,
    search: text(query.search, 60),
    jobActivity: JOB_ACTIVITY_FILTERS.includes(query.jobActivity) ? query.jobActivity : "",
    registeredFrom: parseDay(query.registeredFrom),
    registeredTo: parseDay(query.registeredTo),
    sort: Object.hasOwn(EMPLOYER_SORTS, query.sort) ? query.sort : "newest",
  };
}

/**
 * Builds the MongoDB filter. `employersWithJobs` is the list of employer ids that have
 * posted at least one job (resolved by the service) and is only needed for `jobActivity`.
 */
export function buildEmployerFilter(opts, employersWithJobs = []) {
  const and = [];
  if (opts.search) {
    const rx = new RegExp(escapeRegex(opts.search), "i");
    and.push({ $or: [{ companyName: rx }, { email: rx }] });
  }
  if (opts.jobActivity === "with_jobs") and.push({ _id: { $in: employersWithJobs } });
  if (opts.jobActivity === "no_jobs") and.push({ _id: { $nin: employersWithJobs } });
  if (opts.registeredFrom)
    and.push({ createdAt: { $gte: new Date(`${opts.registeredFrom}T00:00:00.000Z`) } });
  if (opts.registeredTo)
    and.push({ createdAt: { $lte: new Date(`${opts.registeredTo}T23:59:59.999Z`) } });
  return and.length ? { $and: and } : {};
}
