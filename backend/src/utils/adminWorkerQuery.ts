// Pure helpers for the admin worker list (no database access, so they are unit-testable).
export const WORKER_PAGE_DEFAULT = 20;
export const WORKER_PAGE_MAX = 50;

export const WORKER_SORTS = Object.freeze({
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  rating: { rating: -1, totalReviews: -1, _id: -1 },
  experience: { experienceYears: -1, _id: -1 },
  name: { name: 1, _id: 1 },
});

export const AVAILABILITY_FILTERS = ["available", "unavailable"];

export const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const text = (value, max = 80) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

function number(value, { min, max }) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

/** Normalises raw query-string values into a safe, bounded set of list options. */
export function parseWorkerListQuery(query: any = {}) {
  const page = Math.max(1, Math.floor(number(query.page, { min: 1, max: 100000 }) ?? 1));
  const limit = Math.floor(
    number(query.limit, { min: 1, max: WORKER_PAGE_MAX }) ?? WORKER_PAGE_DEFAULT,
  );
  const availability = AVAILABILITY_FILTERS.includes(query.availability)
    ? query.availability
    : "";
  const sort = Object.hasOwn(WORKER_SORTS, query.sort) ? query.sort : "newest";
  return {
    page,
    limit,
    search: text(query.search, 60),
    skill: text(query.skill),
    location: text(query.location),
    availability,
    minRating: number(query.minRating, { min: 0, max: 5 }),
    minExperience: number(query.minExperience, { min: 0, max: 60 }),
    sort,
  };
}

/** Builds the MongoDB filter. User text is always regex-escaped. */
export function buildWorkerFilter(opts) {
  const and = [];
  if (opts.search) {
    const rx = new RegExp(escapeRegex(opts.search), "i");
    and.push({ $or: [{ name: rx }, { phone: rx }, { skills: rx }, { location: rx }] });
  }
  if (opts.skill) and.push({ skills: new RegExp(escapeRegex(opts.skill), "i") });
  if (opts.location) {
    const rx = new RegExp(escapeRegex(opts.location), "i");
    and.push({ $or: [{ location: rx }, { serviceAreas: rx }] });
  }
  // Workers created before the availability block existed count as available (the schema default).
  if (opts.availability === "available") and.push({ "availability.isAvailable": { $ne: false } });
  if (opts.availability === "unavailable") and.push({ "availability.isAvailable": false });
  if (opts.minRating !== null && opts.minRating > 0) and.push({ rating: { $gte: opts.minRating } });
  if (opts.minExperience !== null && opts.minExperience > 0)
    and.push({ experienceYears: { $gte: opts.minExperience } });
  return and.length ? { $and: and } : {};
}

/** Skills are stored as one comma-separated string; the admin UI shows them as a list. */
export const splitSkills = (skills) =>
  typeof skills === "string"
    ? skills
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
