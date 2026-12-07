import AuditLog from "../models/AuditLog.js";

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
      targetId: targetId !== undefined && targetId !== null ? String(targetId) : "",
      targetLabel: targetLabel ?? "",
      details,
      ip: ip ?? (req ? requestIp(req) : ""),
      userAgent: userAgent ?? String(req?.get?.("user-agent") || "").slice(0, 300),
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
