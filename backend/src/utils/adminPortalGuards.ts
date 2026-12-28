import { HttpError } from "../utils/httpError.js";
import { cleanText } from "../utils/adminPortalUtils.js";

// Pure guard helpers for the hybrid Admin portal. They are kept free of
// database access so the exact business rules can be unit-tested and reused.

export const MODERATION_ACTIONS = Object.freeze([
  "approve",
  "reject",
  "suspend",
  "restore",
]);

const ACTION_TO_STATUS = Object.freeze({
  approve: "approved",
  restore: "approved",
  reject: "rejected",
  suspend: "suspended",
});

/**
 * Validate a job moderation request and return the resulting status.
 * Lifecycle (`status`) is never touched here: moderation is independent of
 * whether the job is open, filled or closed.
 */
export function resolveJobModeration({
  action,
  confirmation,
  reason,
  previousModerationStatus,
}: any = {}) {
  if (!MODERATION_ACTIONS.includes(action))
    throw new HttpError(400, "Choose a valid moderation action.");
  if (confirmation !== true)
    throw new HttpError(400, "Confirm this action before continuing.");

  const cleanedReason = cleanText(reason, 1000);
  if (["reject", "suspend"].includes(action) && cleanedReason.length < 5)
    throw new HttpError(
      400,
      "A reason of at least 5 characters is required for rejection or suspension.",
    );

  const next = ACTION_TO_STATUS[action];
  if (previousModerationStatus === next)
    throw new HttpError(409, `This job is already ${next}.`);

  return { moderationStatus: next, reason: cleanedReason };
}

/**
 * Security settings, turning maintenance mode on, and (never allowed)
 * conversation review require the operator to type CONFIRM.
 */
export function requiresSettingsConfirmation(payload: any = {}) {
  return Boolean(
    payload.security ||
      payload.platform?.maintenanceMode === true ||
      payload.jarvis?.allowConversationReview === true,
  );
}

export function assertSettingsConfirmation(payload: any = {}) {
  if (requiresSettingsConfirmation(payload) && payload.confirmation !== "CONFIRM")
    throw new HttpError(
      400,
      "This is a sensitive settings change. Type CONFIRM to proceed.",
    );
}
