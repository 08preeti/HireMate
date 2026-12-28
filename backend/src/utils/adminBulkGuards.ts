import { HttpError } from "./httpError.js";
import { cleanText } from "./adminPortalUtils.js";

// Pure request validation for bulk admin actions (no database access, unit-testable).

export const BULK_MAX_ITEMS = 50;
const OBJECT_ID = /^[a-f\d]{24}$/i;

/** Which actions each entity supports. Workers have no "pending" state, so they are suspend-only. */
export const BULK_ACTIONS = Object.freeze({
  workers: Object.freeze(["suspend"]),
  employers: Object.freeze(["approve", "suspend"]),
  jobs: Object.freeze(["approve", "suspend"]),
});

export const BULK_ENTITIES = Object.freeze(Object.keys(BULK_ACTIONS));

/**
 * Validate a bulk request body and return the cleaned values.
 *  - the action must be allowed for the entity;
 *  - `confirmation` must be exactly `true` (same rule as the single-item actions);
 *  - suspend needs a reason of 5+ characters (it is stored on every item and in every audit row);
 *  - ids must be unique valid ObjectIds, 1..BULK_MAX_ITEMS.
 */
export function validateBulkRequest(entity, body: any = {}) {
  if (!BULK_ENTITIES.includes(entity)) throw new HttpError(404, "Unknown bulk target.");

  const action = body?.action;
  if (typeof action !== "string" || !BULK_ACTIONS[entity].includes(action))
    throw new HttpError(
      400,
      `Choose a valid action for ${entity}: ${BULK_ACTIONS[entity].join(" or ")}.`,
    );

  if (body?.confirmation !== true) throw new HttpError(400, "Confirm this action before continuing.");

  const reason = cleanText(body?.reason, 1000);
  if (action === "suspend" && reason.length < 5)
    throw new HttpError(400, "Provide a clear reason (at least 5 characters).");

  if (!Array.isArray(body?.ids) || body.ids.length === 0)
    throw new HttpError(400, "Select at least one item.");
  if (body.ids.length > BULK_MAX_ITEMS * 4)
    throw new HttpError(400, `Select at most ${BULK_MAX_ITEMS} items at a time.`);

  const ids = [];
  const seen = new Set();
  for (const raw of body.ids) {
    if (typeof raw !== "string" || !OBJECT_ID.test(raw)) throw new HttpError(400, "One of the selected ids is invalid.");
    const id = raw.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  if (ids.length > BULK_MAX_ITEMS)
    throw new HttpError(400, `Select at most ${BULK_MAX_ITEMS} items at a time.`);

  return { action, reason, ids };
}
