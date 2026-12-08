import crypto from "node:crypto";
import { ROLES } from "../constants/roles.js";
import { HttpError } from "./httpError.js";

// Pure, dependency-free rules for user-filed reports (unit-testable without a DB).

export const REPORT_REASON_MIN = 3;
export const REPORT_REASON_MAX = 1000;
// DB-backed ceiling on top of the HTTP limiter, so a restart or a second server
// instance cannot reset a spammer's count.
export const MAX_REPORTS_PER_DAY = 20;

// Who may report what. A worker reports a job or an employer; an employer
// reports a worker or a job (never their own).
export const ALLOWED_TARGETS = Object.freeze({
  [ROLES.WORKER]: ["job", "employer"],
  [ROLES.EMPLOYER]: ["worker", "job"],
});

export function cleanReason(input) {
  if (typeof input !== "string")
    throw new HttpError(400, "Please tell us why you are reporting this");
  const reason = input
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (reason.length < REPORT_REASON_MIN)
    throw new HttpError(400, "Please tell us why you are reporting this");
  if (reason.length > REPORT_REASON_MAX)
    throw new HttpError(
      400,
      `Reason is too long (max ${REPORT_REASON_MAX} characters)`,
    );
  return reason;
}

export function assertTargetAllowed(role, targetType) {
  if (!ALLOWED_TARGETS[role]?.includes(targetType))
    throw new HttpError(
      400,
      `${role === ROLES.EMPLOYER ? "Employers" : "Workers"} cannot report a ${targetType}.`,
    );
}

export function referenceFor(now = new Date()) {
  const day = now.toISOString().slice(2, 10).replace(/-/g, "");
  return `RPT-${day}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}
