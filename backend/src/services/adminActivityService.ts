import AdminLoginActivity from "../models/AdminLoginActivity.js";

export const requestContext = (req) => ({
  ip: String(req.ip || "").slice(0, 64),
  userAgent: String(req.get?.("user-agent") || "").slice(0, 300),
});

/** Best-effort audit log: a logging failure must never break a sign-in. */
export async function logAdminActivity({ admin, email, event, reason, sessionId, ctx = {} }: any) {
  try {
    await (AdminLoginActivity as any).create({
      admin: admin?._id ?? null,
      email: email ?? admin?.email,
      event,
      reason,
      sessionId: sessionId ?? null,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
  } catch (err) {
    console.error("Admin activity log failed:", err.message);
  }
}

export const listAdminActivity = (adminId, limit = 50) =>
  (AdminLoginActivity as any).find({ admin: adminId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .select("event reason ip userAgent createdAt")
    .lean();
