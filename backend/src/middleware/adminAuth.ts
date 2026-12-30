import Admin from "../models/Admin.js";
import AdminSession from "../models/AdminSession.js";
import { env } from "../config/env.js";
import {
  ADMIN_ACCOUNT_TYPES,
  ADMIN_STATUS,
  hasAdminPermission,
} from "../constants/adminRoles.js";
import { HttpError, sendError } from "../utils/httpError.js";
import { safeEqualHex, sha256 } from "../utils/adminCrypto.js";
import { verifyAdminAccessToken } from "../utils/adminToken.js";
import { touchSession } from "../services/adminSessionService.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
export const ADMIN_REQUESTED_WITH = "hiremate-admin";

/** Minimal Cookie header parser (no cookie-parser dependency; admin cookies only). */
export function parseCookies(header) {
  const out = {};
  if (typeof header !== "string") return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i === -1) continue;
    const key = part.slice(0, i).trim();
    if (!key || key in out) continue;
    try {
      out[key] = decodeURIComponent(part.slice(i + 1).trim()).trim();
    } catch {
      out[key] = part.slice(i + 1).trim();
    }
  }
  return out;
}

export const readAdminCookie = (req, name) =>
  parseCookies(req.headers.cookie)[name];

/** 503 when ADMIN_JWT_SECRET is missing / weak — the portal is simply switched off. */
export function requireAdminEnabled(req, res, next) {
  if (!env.admin.enabled)
    return res
      .status(503)
      .json({ message: "The admin portal is not configured on this server" });
  return next();
}

/** Admin responses carry session material and must never be cached. */
export function adminNoStore(req, res, next) {
  res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });
  next();
}

/**
 * CSRF layer 1 — for every state-changing admin request:
 *  • a browser Origin, when present, must be an allowed frontend origin;
 *  • the custom `X-Requested-With` header must be present. Browsers cannot add it
 *    cross-origin without a CORS preflight, which only allowed origins pass.
 */
export function adminRequestGuard(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get("origin");
  if (origin && !env.corsOrigins.includes(origin.replace(/\/$/, "")))
    return res.status(403).json({ message: "Origin not allowed" });
  if (req.get("x-requested-with") !== ADMIN_REQUESTED_WITH)
    return res.status(403).json({ message: "Missing required request header" });
  return next();
}

/** CSRF layer 2 — per-session token (returned in JSON, held in memory by the SPA) checked against its stored hash. */
export function assertAdminCsrf(req, session) {
  const token = req.get("x-csrf-token");
  if (
    !token ||
    !session?.csrfHash ||
    !safeEqualHex(sha256(token), session.csrfHash)
  )
    throw new HttpError(403, "Invalid or missing CSRF token");
}

export function requireAdminCsrf(req, res, next) {
  try {
    assertAdminCsrf(req, req.adminSession);
    return next();
  } catch (err) {
    return sendError(res, err, "CSRF check failed");
  }
}

/**
 * Resolves the signed-in admin from the HttpOnly access-token cookie.
 * Rejects: bad signature / issuer / audience / expiry, revoked or expired session,
 * mismatched token version, disabled account. Worker / Employer tokens can never pass:
 * they are signed with a different secret and carry no admin issuer/audience.
 */
export async function resolveAdminFromRequest(req) {
  const token = readAdminCookie(req, env.admin.cookies.access);
  if (!token) throw new HttpError(401, "Admin authentication required");

  const { adminId, sessionId, tokenVersion } = verifyAdminAccessToken(token);

  // Both ids come from the verified token, so the two lookups can run side by side.
  const [session, admin] = await Promise.all([
    (AdminSession as any).findById(sessionId),
    (Admin as any).findById(adminId),
  ]);
  const now = new Date();
  if (
    !session ||
    session.revokedAt ||
    String(session.admin) !== String(adminId) ||
    session.tokenVersion !== tokenVersion ||
    session.expiresAt <= now ||
    session.absoluteExpiresAt <= now
  )
    throw new HttpError(401, "Your admin session is no longer valid");

  if (
    !admin ||
    admin.status !== ADMIN_STATUS.ACTIVE ||
    admin.tokenVersion !== tokenVersion
  )
    throw new HttpError(401, "Your admin session is no longer valid");

  return { admin, session };
}

export async function authenticateAdmin(req, res, next) {
  try {
    const { admin, session } = await resolveAdminFromRequest(req);
    req.admin = admin;
    req.adminSession = session;
    touchSession(session).catch(() => {});
    return next();
  } catch (err) {
    return sendError(res, err, "Admin authentication failed");
  }
}

/**
 * Use after authenticateAdmin. Only the Super Admin account may manage staff
 * admins — granting `admins.manage` to a Staff Admin must never be enough.
 */
export const requireSuperAdmin = (req, res, next) => {
  if (!req.admin)
    return res.status(401).json({ message: "Admin authentication required" });
  if (req.admin.accountType !== ADMIN_ACCOUNT_TYPES.SUPER_ADMIN)
    return res.status(403).json({ message: "Super Admin access required" });
  return next();
};

/** Use after authenticateAdmin. Super Admin passes everything; Staff Admins need every listed permission. */
export const requireAdminPermission =
  (...permissions) =>
  (req, res, next) => {
    if (!req.admin)
      return res.status(401).json({ message: "Admin authentication required" });
    if (!permissions.every((p) => hasAdminPermission(req.admin, p)))
      return res
        .status(403)
        .json({ message: "You do not have permission to do this" });
    return next();
  };
