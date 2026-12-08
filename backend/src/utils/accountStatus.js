import { HttpError } from "./httpError.js";

export const ACCOUNT_SUSPENDED = "ACCOUNT_SUSPENDED";

/**
 * A Worker/Employer is blocked when it carries a status other than "active"
 * (today that is "suspended"; "disabled" and any future non-active value are
 * treated the same, so a new status can never silently grant access).
 * Legacy records with no status field (undefined, null or "") are ACTIVE.
 */
export function isAccountBlocked(account) {
  const status =
    typeof account?.status === "string" ? account.status.trim().toLowerCase() : "";
  return status !== "" && status !== "active";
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
  });
}

export function assertAccountActive(account, role) {
  if (isAccountBlocked(account)) throw accountSuspendedError(account, role);
}
