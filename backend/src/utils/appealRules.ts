// Pure appeal rules (no database). Used by services/appealService.js and unit-tested directly.

export const APPEAL_MIN_CHARS = 20;
export const APPEAL_MAX_CHARS = 2000;
// After a denial the user must wait before appealing again (stops appeal spam).
export const APPEAL_COOLDOWN_HOURS = 24;

/** Can this user appeal right now? */
export function appealEligibility({ suspended, pending, lastDeniedAt, now = Date.now() }) {
  if (!suspended) return { canAppeal: false, reason: "not_suspended" };
  if (pending) return { canAppeal: false, reason: "pending" };
  if (lastDeniedAt) {
    const retryAt = new Date(new Date(lastDeniedAt).getTime() + APPEAL_COOLDOWN_HOURS * 3600_000);
    if (retryAt.getTime() > now) return { canAppeal: false, reason: "cooldown", retryAt };
  }
  return { canAppeal: true, reason: null };
}
