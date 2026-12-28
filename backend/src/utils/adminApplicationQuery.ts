// Pure helpers for the admin application list/detail (no database access or Mongoose import,
// so they are unit-testable). Application management is READ-ONLY.
import { escapeRegex, splitSkills } from "./adminWorkerQuery.js";
import { parseDay } from "./adminEmployerQuery.js";

export const APPLICATION_PAGE_DEFAULT = 20;
export const APPLICATION_PAGE_MAX = 50;

// Mirrors the `status` enum of the Application model (a unit test keeps the two in step).
export const APPLICATION_STATUSES = Object.freeze([
  "pending",
  "declined",
  "accepted",
  "confirmed",
  "rejected",
  "on_the_way",
  "arrived",
  "completed",
  "withdrawn",
  "cancelled",
]);

export const REVIEW_FILTERS = Object.freeze(["rated", "unrated"]);

export const APPLICATION_SORTS = Object.freeze({
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  updated: { updatedAt: -1, _id: -1 },
});

const OBJECT_ID = /^[a-f\d]{24}$/i;

const text = (value, max = 80) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const objectId = (value) =>
  typeof value === "string" && OBJECT_ID.test(value) ? value : "";

function int(value, { min, max }) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/** Normalises raw query-string values into a safe, bounded set of list options. */
export function parseApplicationListQuery(query: any = {}) {
  return {
    page: int(query.page, { min: 1, max: 100000 }) ?? 1,
    limit: int(query.limit, { min: 1, max: APPLICATION_PAGE_MAX }) ?? APPLICATION_PAGE_DEFAULT,
    search: text(query.search, 60),
    status: APPLICATION_STATUSES.includes(query.status) ? query.status : "",
    jobId: objectId(query.jobId),
    employerId: objectId(query.employerId),
    workerId: objectId(query.workerId),
    appliedFrom: parseDay(query.appliedFrom),
    appliedTo: parseDay(query.appliedTo),
    reviews: REVIEW_FILTERS.includes(query.reviews) ? query.reviews : "",
    sort: Object.hasOwn(APPLICATION_SORTS, query.sort) ? query.sort : "newest",
  };
}

/**
 * Builds the MongoDB filter. The service resolves the ids of workers, employers and jobs whose
 * name/title matches the search text and passes them in, so one search box covers all of them.
 */
export function buildApplicationFilter(
  opts,
  { workerIds = [], employerIds = [], jobIds = [] } = {},
) {
  const and = [];
  if (opts.search) {
    if (OBJECT_ID.test(opts.search)) {
      and.push({ _id: opts.search });
    } else {
      const rx = new RegExp(escapeRegex(opts.search), "i");
      const or = [{ applicantName: rx }, { applicantContact: rx }];
      if (workerIds.length) or.push(({ worker: { $in: workerIds } } as any));
      if (employerIds.length) or.push(({ employer: { $in: employerIds } } as any));
      if (jobIds.length) or.push(({ job: { $in: jobIds } } as any));
      and.push({ $or: or });
    }
  }
  if (opts.status) and.push({ status: opts.status });
  if (opts.jobId) and.push({ job: opts.jobId }); // Mongoose casts the id string in find/count
  if (opts.employerId) and.push({ employer: opts.employerId });
  if (opts.workerId) and.push({ worker: opts.workerId });
  if (opts.appliedFrom)
    and.push({ createdAt: { $gte: new Date(`${opts.appliedFrom}T00:00:00.000Z`) } });
  if (opts.appliedTo)
    and.push({ createdAt: { $lte: new Date(`${opts.appliedTo}T23:59:59.999Z`) } });
  if (opts.reviews === "rated")
    and.push({ $or: [{ rating: { $gt: 0 } }, { employerRating: { $gt: 0 } }] });
  if (opts.reviews === "unrated")
    and.push({ $nor: [{ rating: { $gt: 0 } }, { employerRating: { $gt: 0 } }] });
  return and.length ? { $and: and } : {};
}

const pickLang = (field) => field?.en || field?.hi || field?.mr || "";
const idOf = (value) => (value ? String(value._id ?? value) : null);
const starsOf = (n) => (Number.isFinite(n) && n > 0 ? n : null);

/** Job / worker / employer search for the list: name/title fields only. */
export const jobSearchFilter = (search) => {
  const rx = new RegExp(escapeRegex(search), "i");
  return {
    $or: [
      { "jobTitle.en": rx },
      { "jobTitle.hi": rx },
      { "jobTitle.mr": rx },
      { companyName: rx },
      { category: rx },
    ],
  };
};

/** One row of the admin application list. No contact numbers, messages or locations. */
export function shapeApplicationListItem(app, { job, worker, employer }: any = {}) {
  return {
    id: String(app._id),
    status: app.status,
    job: { id: idOf(app.job), title: pickLang(job?.jobTitle) },
    worker: {
      id: idOf(app.worker),
      name: worker?.name || app.applicantName || "",
    },
    employer: {
      id: idOf(app.employer),
      companyName: employer?.companyName || job?.companyName || "",
    },
    rating: starsOf(app.rating),
    employerRating: starsOf(app.employerRating),
    appliedAt: app.createdAt,
    updatedAt: app.updatedAt,
    completedAt: app.completedAt || null,
  };
}

const review = (rating, text, at) =>
  starsOf(rating) || (typeof text === "string" && text.trim())
    ? { rating: starsOf(rating), review: text || "", ratedAt: at || null }
    : null;

/** The stored timeline, oldest first. Older records without one get a single derived entry. */
export function shapeTimeline(app) {
  const stored = Array.isArray(app.timeline) ? app.timeline : [];
  if (!stored.length)
    return [{ event: "submitted", at: app.createdAt, by: "worker", note: "", derived: true }];
  return stored
    .map((t, index) => ({ t, index }))
    .sort((a, b) => (new Date(a.t.at) as any) - (new Date(b.t.at) as any) || a.index - b.index)
    .map(({ t }) => ({
      event: t.event,
      at: t.at,
      by: t.by,
      note: t.note || "",
      derived: false,
    }));
}

/**
 * Full admin application detail (read-only). `liveLocation` is intentionally never copied:
 * live GPS positions are not shown to admins; only whether consent was given.
 */
export function shapeApplicationDetail(app, { job, worker, employer }: any = {}) {
  const workerPresent = !!worker;
  const vacancies = Number.isInteger(job?.vacancies) && job.vacancies > 0 ? job.vacancies : 1;
  const filled = Math.min(
    Number.isInteger(job?.filledPositions) && job.filledPositions > 0 ? job.filledPositions : 0,
    vacancies,
  );
  return {
    application: {
      id: String(app._id),
      status: app.status,
      isCompleted: !!app.isCompleted,
      applicantName: app.applicantName || "",
      applicantContact: app.applicantContact || "",
      message: app.message || "",
      appliedAt: app.createdAt,
      updatedAt: app.updatedAt,
      completionRequestedAt: app.completionRequestedAt || null,
      completionRejection: app.completionRejection?.reason || app.completionRejection?.at
        ? { reason: app.completionRejection.reason || "", at: app.completionRejection.at || null }
        : null,
      completedAt: app.completedAt || null,
      cancellationReason: app.cancellationReason || "",
      locationConsent: { given: !!app.locationConsent, at: app.locationConsentAt || null },
    },
    timeline: shapeTimeline(app),
    worker: {
      id: idOf(app.worker),
      exists: workerPresent,
      name: worker?.name || app.applicantName || "",
      phone: worker?.phone || "",
      location: worker?.location || "",
      gender: worker?.gender || "",
      skills: splitSkills(worker?.skills),
      experienceYears: worker?.experienceYears ?? null,
      rating: worker?.rating || 0,
      totalReviews: worker?.totalReviews || 0,
      registeredAt: worker?.createdAt || null,
    },
    employer: {
      id: idOf(app.employer),
      exists: !!employer,
      companyName: employer?.companyName || job?.companyName || "",
      email: employer?.email || "",
      registeredAt: employer?.createdAt || null,
    },
    job: {
      id: idOf(app.job),
      exists: !!job,
      title: pickLang(job?.jobTitle),
      category: job?.category || "",
      location: pickLang(job?.location),
      city: job?.city || "",
      salary: job?.salary ?? null,
      salaryUnit: job?.salaryUnit || null,
      jobType: job?.jobType || null,
      startDate: job?.startDate || null,
      vacancies,
      filledPositions: filled,
      status: job?.status || null,
      postedAt: job?.createdAt || null,
    },
    reviews: {
      // Written by the employer about the worker.
      ofWorker: review(app.rating, app.review, app.ratedAt),
      // Written by the worker about the employer.
      ofEmployer: review(app.employerRating, app.employerReview, app.employerRatedAt),
    },
  };
}
