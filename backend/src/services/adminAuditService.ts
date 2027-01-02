import AuditLog from "../models/AuditLog.js";
import { redactSensitive } from "../utils/auditSanitizer.js";
import { AUDIT_TYPES, VIEW_DEDUPE_MS } from "../constants/auditEvents.js";

export function requestIp(req) {
  return String(req.ip || req.socket?.remoteAddress || "").slice(0, 64);
}

/**
 * Append an immutable audit record. Audit writes must never break the primary
 * action, so failures are logged server-side and swallowed.
 */
export async function recordAudit({
  req,
  adminId,
  actorName,
  actorEmail,
  action,
  module,
  targetType,
  targetId,
  targetLabel,
  details,
  type,
  before,
  after,
  ip,
  userAgent,
}: Record<string, any>) {
  try {
    const actor = req?.admin;
    await (AuditLog as any).create({
      adminId: adminId ?? actor?._id,
      actorName: actorName ?? actor?.name ?? "System",
      actorEmail: actorEmail ?? actor?.email ?? "system@hiremate.local",
      action,
      module,
      targetType: targetType ?? "",
      targetId: targetId !== undefined && targetId !== null ? String(targetId) : "",
      targetLabel: targetLabel ?? "",
      details: redactSensitive(details),
      type: type || AUDIT_TYPES.ACTION,
      before: redactSensitive(before),
      after: redactSensitive(after),
      ip: ip ?? (req ? requestIp(req) : ""),
      userAgent: userAgent ?? String(req?.get?.("user-agent") || "").slice(0, 300),
      occurredAt: new Date(),
    });
  } catch (err) {
    console.error("Admin audit log failed:", err.message);
  }
}

/**
 * `req.auditContext` (an object) is merged into every audit record's `details`. Bulk actions use
 * it to stamp each per-item entry with the shared `bulkId`, so the items stay separate audit rows
 * but can still be grouped.
 */
export const auditFromRequest = (req, input) =>
  recordAudit({
    ...input,
    details:
      req?.auditContext && typeof req.auditContext === "object"
        ? { ...(input.details || {}), ...req.auditContext }
        : input.details,
    req,
    adminId: input.adminId ?? req?.admin?._id,
    actorName: input.actorName ?? req?.admin?.name,
    actorEmail: input.actorEmail ?? req?.admin?.email,
  });

export async function auditReadOrExport(req, event, details = {}, target: any = {}) {
  const dedupeMs =
    event.type === AUDIT_TYPES.VIEW
      ? target.targetId
        ? VIEW_DEDUPE_MS.detail
        : VIEW_DEDUPE_MS.overview
      : 0;
  if (dedupeMs > 0) {
    const recent = await (AuditLog as any).findOne({
      action: event.action,
      adminId: req?.admin?._id,
      targetId: target.targetId ? String(target.targetId) : "",
      occurredAt: { $gte: new Date(Date.now() - dedupeMs) },
    }).sort({ occurredAt: -1 });
    if (recent) return;
  }
  await auditFromRequest(req, {
    action: event.action,
    module: event.module,
    type: event.type,
    targetType: target.targetType,
    targetId: target.targetId,
    targetLabel: target.targetLabel,
    details,
  });
}
