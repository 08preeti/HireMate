import { HttpError } from "./httpError.js";

export const ACCOUNT_SUSPENDED = "ACCOUNT_SUSPENDED";

/**
 * A Worker/Employer is blocked when it carries a status other than "active"
 * (today that is "suspended"; "disabled" and any future non-active value are
 * treated the same, so a new status can never silently grant access).
 * Legacy records with no status field (undefined, null or "") are ACTIVE.
 */
export function isAccountBlocked(account, now = new Date()) {
  const status =
    typeof account?.status === "string" ? account.status.trim().toLowerCase() : "";
  if (status === "" || status === "active") return false;
  if (status === "suspended" && account?.suspendedUntil) {
    const until = new Date(account.suspendedUntil).getTime();
    if (Number.isFinite(until) && until <= new Date(now).getTime()) return false;
  }
  return true;
}

const MESSAGES = {
  worker:
    "Your HireMate account has been suspended. You cannot sign in or use the app until it is reactivated. Please contact HireMate support.",
  employer:
    "Your HireMate employer account has been suspended. You cannot sign in or use the app until it is reactivated. Please contact HireMate support.",
};

/** 403 with a stable machine-readable code, the admin's reason and the role. */
export function accountSuspendedError(account, role) {
  return new HttpError(403, MESSAGES[role] || MESSAGES.worker, {
    code: ACCOUNT_SUSPENDED,
    role,
    reason: String(account?.suspensionReason || ""),
    suspendedAt: account?.suspendedAt || null,
    suspendedUntil: account?.suspendedUntil || null,
  });
}

export function assertAccountActive(account, role) {
  if (isAccountBlocked(account)) throw accountSuspendedError(account, role);
}

/** True when an account is actively suspended or disabled (preserves pending/rejected approval states). */
export function isAccountSuspended(account, now = new Date()) {
  const status =
    typeof account?.status === "string" ? account.status.trim().toLowerCase() : "";
  return (status === "suspended" || status === "disabled") && isAccountBlocked(account, now);
}
