import { HttpError } from "./httpError.js";

// Pure rules for the employer approval flow (unit-testable without a DB).
//
// A missing or unknown status means "active": employers created before this
// feature have no status field and must keep working without a migration.

export const EMPLOYER_STATUSES = Object.freeze(["active", "pending", "rejected", "suspended"]);
export const REJECTION_REASON_MIN = 5;
export const REJECTION_REASON_MAX = 500;

export const effectiveEmployerStatus = (employer) =>
  EMPLOYER_STATUSES.includes(employer?.status) ? employer.status : "active";

/** Returns null when the employer may post jobs, otherwise the reason it is blocked. */
export function jobPostingBlock(employer) {
  const status = effectiveEmployerStatus(employer);
  if (status === "pending")
    return {
      status,
      message:
        "Your employer account is waiting for admin approval. You can post jobs as soon as it is approved.",
    };
  if (status === "rejected") {
    const why = String(employer?.rejectionReason || "").trim();
    return {
      status,
      message: `Your employer account was not approved${why ? `: ${why}` : "."} You cannot post jobs. Please contact support if you think this is a mistake.`,
    };
  }
  return null;
}

export function cleanRejectionReason(input) {
  const reason = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  if (reason.length < REJECTION_REASON_MIN)
    throw new HttpError(400, "Give a reason for rejecting this employer (at least 5 characters).");
  if (reason.length > REJECTION_REASON_MAX)
    throw new HttpError(400, `Rejection reason is too long (max ${REJECTION_REASON_MAX} characters).`);
  return reason;
}
