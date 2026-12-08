import AuditLog from "../models/AuditLog.js";
import { AUDIT_TYPES } from "../constants/auditEvents.js";
import { redactSensitive } from "../utils/auditSanitizer.js";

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
  type = AUDIT_TYPES.ACTION,
  before,
  after,
  ip,
  userAgent,
}) {
  try {
    const actor = req?.admin;
    await AuditLog.create({
      adminId: adminId ?? actor?._id,
      actorName: actorName ?? actor?.name ?? "System",
      actorEmail: actorEmail ?? actor?.email ?? "system@hiremate.local",
      action,
      module,
      targetType: targetType ?? "",
      targetId:
        targetId !== undefined && targetId !== null ? String(targetId) : "",
      targetLabel: targetLabel ?? "",
      type,
      // Whatever the caller passes, secrets (passwords, tokens, hashes, ...) are redacted here.
      details: redactSensitive(details),
      before: redactSensitive(before),
      after: redactSensitive(after),
      ip: ip ?? (req ? requestIp(req) : ""),
      userAgent:
        userAgent ?? String(req?.get?.("user-agent") || "").slice(0, 300),
      occurredAt: new Date(),
    });
  } catch (err) {
    console.error("Admin audit log failed:", err.message);
  }
}

export const auditFromRequest = (req, input) =>
  recordAudit({
    ...input,
    req,
    adminId: input.adminId ?? req?.admin?._id,
    actorName: input.actorName ?? req?.admin?.name,
    actorEmail: input.actorEmail ?? req?.admin?.email,
  });

/**
 * Records a read or export event (see constants/auditEvents.js). `dedupeMs` collapses repeats by the
 * same admin on the same target into one entry per window, so dashboards that refresh and paging
 * through the audit log do not flood the trail. Never throws: a read must not fail because of audit.
 */
export async function recordAdminEvent(
  req,
  event,
  {
    targetType,
    targetId,
    targetLabel,
    details,
    before,
    after,
    dedupeMs = 0,
  } = {},
) {
  try {
    if (dedupeMs > 0 && req?.admin?._id) {
      const recent = await AuditLog.exists({
        adminId: req.admin._id,
        action: event.action,
        targetId:
          targetId !== undefined && targetId !== null ? String(targetId) : "",
        occurredAt: { $gte: new Date(Date.now() - dedupeMs) },
      });
      if (recent) return;
    }
    await auditFromRequest(req, {
      action: event.action,
      module: event.module,
      type: event.type,
      targetType,
      targetId,
      targetLabel,
      details,
      before,
      after,
    });
  } catch (err) {
    console.error("Admin audit event failed:", err.message);
  }
}
