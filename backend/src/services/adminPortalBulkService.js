import crypto from "node:crypto";
import { HttpError } from "../utils/httpError.js";
import { validateBulkRequest } from "../utils/adminBulkGuards.js";
import { suspendWorker } from "./adminPortalWorkerService.js";
import { approveEmployer, suspendEmployer } from "./adminPortalEmployerService.js";
import { moderateJob } from "./adminPortalJobService.js";
import { auditFromRequest } from "./adminAuditService.js";

// Bulk approve / suspend. Each item runs through the SAME single-item service the one-by-one
// buttons use, so validation, state rules and the per-item audit row are identical. Items are
// independent: one failure never stops or rolls back the others, and the response reports each.

const HANDLERS = {
  workers: {
    suspend: (itemReq) => suspendWorker(itemReq),
  },
  employers: {
    approve: (itemReq) => approveEmployer(itemReq),
    suspend: (itemReq) => suspendEmployer(itemReq),
  },
  jobs: {
    approve: (itemReq) => moderateJob(itemReq),
    suspend: (itemReq) => moderateJob(itemReq),
  },
};

const MODULE_OF = { workers: "workers", employers: "employers", jobs: "jobs" };

/** A per-item request: inherits admin, IP and headers from the real request, with its own params/body. */
function itemRequest(req, { id, body, bulkId }) {
  return Object.create(req, {
    params: { value: { id } },
    body: { value: body },
    auditContext: { value: { bulk: true, bulkId } },
  });
}

export async function runBulkAction(req) {
  const entity = req.params.entity;
  const { action, reason, ids } = validateBulkRequest(entity, req.body);
  const bulkId = crypto.randomUUID();

  const results = [];
  for (const id of ids) {
    // Jobs go through the moderation endpoint, which takes the action in the body.
    const body =
      entity === "jobs"
        ? { action, reason, confirmation: true }
        : { reason, confirmation: true };
    try {
      await HANDLERS[entity][action](itemRequest(req, { id, body, bulkId }));
      results.push({ id, ok: true });
    } catch (err) {
      if (err instanceof HttpError) {
        results.push({ id, ok: false, error: err.message });
      } else {
        console.error(`[bulk] ${entity}.${action} failed for ${id}:`, err);
        results.push({ id, ok: false, error: "Unexpected error. This item was not changed." });
      }
    }
  }

  const succeeded = results.filter((r) => r.ok).length;
  const summary = {
    bulkId,
    entity,
    action,
    requested: ids.length,
    succeeded,
    failed: ids.length - succeeded,
    results,
  };

  await auditFromRequest(req, {
    action: `bulk.${entity}.${action}`,
    module: MODULE_OF[entity],
    targetType: entity,
    targetLabel: `${succeeded}/${ids.length} ${entity}`,
    details: {
      bulkId,
      reason,
      requested: ids.length,
      succeeded,
      failed: ids.length - succeeded,
      failedIds: results.filter((r) => !r.ok).map((r) => r.id),
    },
  });

  return summary;
}
