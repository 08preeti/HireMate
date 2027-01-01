import { HttpError } from "./httpError.js";

// Public visibility of a job = its moderationStatus is "approved".
// Jobs created before the Admin portal have NO moderationStatus: they were
// implicitly approved, so missing / null counts as approved. Anything else
// (pending, rejected, suspended, or an unknown future value) is NOT public.

export const JOB_NOT_AVAILABLE = "JOB_NOT_AVAILABLE";

/** Mongo filter fragment: approved, or field missing/null. Spread it into a Job query. */
const PUBLIC_MODERATION_STATUSES: ("approved" | null)[] = [
  "approved",
  null,
];

export const publicJobFilter = () => ({
  moderationStatus: {
    $in: PUBLIC_MODERATION_STATUSES,
  },
});

/** Fields that are internal to admins; only the owning employer may see them. */
export const ADMIN_ONLY_JOB_FIELDS = "-moderationReason -moderatedBy -moderatedAt";

export function isJobPublic(job) {
  const status = job?.moderationStatus;
  return status === undefined || status === null || status === "approved";
}

/** Apply / accept paths: a job that is not approved cannot take applications. */
export function assertJobApproved(job) {
  if (!isJobPublic(job))
    throw new HttpError(409, "This job is no longer available", {
      code: JOB_NOT_AVAILABLE,
    });
}
