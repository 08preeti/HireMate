import mongoose from "mongoose";
import Admin from "../models/Admin.js";
import AdminSession from "../models/AdminSession.js";
import { env } from "../config/env.js";
import { ADMIN_STATUS } from "../constants/adminRoles.js";
import { HttpError } from "../utils/httpError.js";
import { randomToken, safeEqualHex, sha256 } from "../utils/adminCrypto.js";
import { signAdminAccessToken } from "../utils/adminToken.js";
import { ADMIN_ACTIVITY } from "../models/AdminLoginActivity.js";
import { logAdminActivity } from "./adminActivityService.js";
import { getSecurityPolicy } from "./adminSettingsRuntime.js";

// A second tab may legitimately present the just-rotated token; inside this
// window that is treated as a lost race, not as theft.
const REUSE_GRACE_MS = 10_000;
const SESSION_TOUCH_MS = 60_000;

const SESSION_EXPIRED = "Your session has expired. Please sign in again.";

const refreshExpiryFor = (absoluteExpiresAt, now = Date.now()) =>
  new Date(Math.min(now + env.admin.refreshTtlSeconds * 1000, absoluteExpiresAt.getTime()));

function issueTokens(admin, session, refreshSecret, csrfToken) {
  return {
    accessToken: signAdminAccessToken({
      adminId: admin._id,
      sessionId: session._id,
      tokenVersion: session.tokenVersion,
    }),
    accessExpiresAt: new Date(Date.now() + env.admin.accessTtlSeconds * 1000),
    refreshToken: `${session._id}.${refreshSecret}`,
    refreshExpiresAt: session.expiresAt,
    csrfToken,
  };
}

export async function createAdminSession(admin, { ip, userAgent, mfaVerified = false }: any = {}) {
  const now = Date.now();
  const _id = new mongoose.Types.ObjectId();
  const refreshSecret = randomToken(32);
  const csrfToken = randomToken(32);
  // The portal's Security setting controls new session length, capped by the
  // server's own absolute maximum so configuration can never weaken the env cap.
  const policy = await getSecurityPolicy();
  const maxSeconds = Math.min(
    env.admin.sessionMaxSeconds,
    Math.max(60, policy.sessionHours * 3600),
  );
  const absoluteExpiresAt = new Date(now + maxSeconds * 1000);
  const session = await (AdminSession as any).create({
    _id,
    admin: admin._id,
    refreshTokenHash: sha256(refreshSecret),
    csrfHash: sha256(csrfToken),
    tokenVersion: admin.tokenVersion,
    mfaVerified,
    ip,
    userAgent,
    lastUsedAt: new Date(now),
    expiresAt: refreshExpiryFor(absoluteExpiresAt, now),
    absoluteExpiresAt,
  });
  return { session, ...issueTokens(admin, session, refreshSecret, csrfToken) };
}

export function parseRefreshToken(raw) {
  if (typeof raw !== "string") return null;
  const [sid, secret, ...rest] = raw.split(".");
  if (rest.length || !/^[a-f\d]{24}$/i.test(sid || "") || !secret || secret.length > 200)
    return null;
  return { sid, secret };
}

export async function revokeSessionById(sessionId, reason) {
  await (AdminSession as any).updateOne(
    { _id: sessionId, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date(), revokedReason: reason } },
  );
}

/**
 * Refresh-token ROTATION: every use of a refresh token yields a brand-new one and
 * invalidates the old. Presenting an already-rotated token again (outside the
 * grace window) revokes the session — the token was likely stolen.
 */
export async function rotateAdminSession(rawRefreshToken, ctx: any = {}) {
  const parsed = parseRefreshToken(rawRefreshToken);
  if (!parsed) throw new HttpError(401, SESSION_EXPIRED);

  const session = await (AdminSession as any).findById(parsed.sid);
  if (!session || session.revokedAt) throw new HttpError(401, SESSION_EXPIRED);

  const presented = sha256(parsed.secret);

  if (
    session.previousRefreshTokenHash &&
    safeEqualHex(presented, session.previousRefreshTokenHash)
  ) {
    const recentlyRotated =
      session.rotatedAt && Date.now() - session.rotatedAt.getTime() < REUSE_GRACE_MS;
    if (!recentlyRotated) {
      await revokeSessionById(session._id, "refresh_token_reuse");
      await logAdminActivity(({
        admin: { _id: session.admin },
        event: ADMIN_ACTIVITY.REFRESH_REUSE,
        reason: "A rotated refresh token was presented again; session revoked",
        sessionId: session._id,
        ctx,
      } as any));
    }
    throw new HttpError(401, SESSION_EXPIRED);
  }
  if (!safeEqualHex(presented, session.refreshTokenHash))
    throw new HttpError(401, SESSION_EXPIRED);

  const now = new Date();
  if (session.expiresAt <= now || session.absoluteExpiresAt <= now)
    throw new HttpError(401, SESSION_EXPIRED);

  const admin = await (Admin as any).findById(session.admin);
  if (
    !admin ||
    admin.status !== ADMIN_STATUS.ACTIVE ||
    admin.tokenVersion !== session.tokenVersion
  ) {
    await revokeSessionById(session._id, "account_state_changed");
    throw new HttpError(401, SESSION_EXPIRED);
  }

  const newSecret = randomToken(32);
  const csrfToken = randomToken(32);
  // Atomic compare-and-swap: only one concurrent request can win the rotation.
  const updated = await (AdminSession as any).findOneAndUpdate(
    { _id: session._id, refreshTokenHash: session.refreshTokenHash, revokedAt: { $exists: false } },
    {
      $set: {
        previousRefreshTokenHash: session.refreshTokenHash,
        refreshTokenHash: sha256(newSecret),
        csrfHash: sha256(csrfToken),
        rotatedAt: now,
        lastUsedAt: now,
        expiresAt: refreshExpiryFor(session.absoluteExpiresAt, now.getTime()),
        ip: ctx.ip ?? session.ip,
        userAgent: ctx.userAgent ?? session.userAgent,
      },
    },
    { new: true },
  );
  if (!updated) throw new HttpError(401, SESSION_EXPIRED);

  return { admin, session: updated, ...issueTokens(admin, updated, newSecret, csrfToken) };
}

export async function touchSession(session) {
  if (Date.now() - new Date(session.lastUsedAt).getTime() < SESSION_TOUCH_MS) return;
  await (AdminSession as any).updateOne({ _id: session._id }, { $set: { lastUsedAt: new Date() } });
}

const activeFilter = (adminId) => ({
  admin: adminId,
  revokedAt: { $exists: false },
  expiresAt: { $gt: new Date() },
  absoluteExpiresAt: { $gt: new Date() },
});

export async function listAdminSessions(adminId, currentSessionId) {
  const sessions = await (AdminSession as any).find(activeFilter(adminId))
    .sort({ lastUsedAt: -1 })
    .select("ip userAgent createdAt lastUsedAt expiresAt")
    .lean();
  return sessions.map((s) => ({
    id: String(s._id),
    ip: s.ip,
    userAgent: s.userAgent,
    createdAt: s.createdAt,
    lastUsedAt: s.lastUsedAt,
    expiresAt: s.expiresAt,
    current: String(s._id) === String(currentSessionId),
  }));
}

/** Revoke ONE of the admin's own sessions. Returns false when it is not theirs / not active. */
export async function revokeOwnSession(adminId, sessionId, ctx = {}) {
  const res = await (AdminSession as any).updateOne(
    { _id: sessionId, ...activeFilter(adminId) },
    { $set: { revokedAt: new Date(), revokedReason: "revoked_by_admin" } },
  );
  if (res.modifiedCount !== 1) return false;
  await logAdminActivity(({
    admin: { _id: adminId },
    event: ADMIN_ACTIVITY.SESSION_REVOKED,
    sessionId,
    ctx,
  } as any));
  return true;
}

export async function revokeOtherSessions(adminId, currentSessionId, ctx = {}) {
  const res = await AdminSession.updateMany(
    { ...activeFilter(adminId), _id: { $ne: currentSessionId } },
    { $set: { revokedAt: new Date(), revokedReason: "revoked_others_by_admin" } },
  );
  if (res.modifiedCount)
    await logAdminActivity(({
      admin: { _id: adminId },
      event: ADMIN_ACTIVITY.SESSIONS_REVOKED_ALL,
      reason: `Signed out ${res.modifiedCount} other session(s)`,
      ctx,
    } as any));
  return res.modifiedCount;
}

/** Sign out everywhere: revoke every session AND bump tokenVersion so any live access token dies too. */
export async function revokeAllSessions(adminId, ctx = {}) {
  await (Admin as any).updateOne({ _id: adminId }, { $inc: { tokenVersion: 1 } });
  const res = await AdminSession.updateMany(
    { admin: adminId, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date(), revokedReason: "revoked_all_by_admin" } },
  );
  await logAdminActivity(({
    admin: { _id: adminId },
    event: ADMIN_ACTIVITY.SESSIONS_REVOKED_ALL,
    reason: "Signed out of every session",
    ctx,
  } as any));
  return res.modifiedCount;
}
