import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { HttpError } from "./httpError.js";

// Admin JWTs: separate secret + issuer + audience, HS256 only, and a `use` claim
// so a short-lived MFA challenge can never be presented as an access token.
const base = () => ({
  algorithm: "HS256",
  issuer: env.admin.jwtIssuer,
  audience: env.admin.jwtAudience,
});

const verifyOpts = () => ({
  algorithms: ["HS256"],
  issuer: env.admin.jwtIssuer,
  audience: env.admin.jwtAudience,
});

export function signAdminAccessToken(
  { adminId, sessionId, tokenVersion },
  { expiresIn = env.admin.accessTtlSeconds } = {},
) {
  return (jwt.sign as any)(
    { use: "admin_access", sid: String(sessionId), tv: tokenVersion },
    env.admin.jwtSecret,
    { ...base(), subject: String(adminId), expiresIn },
  );
}

export function verifyAdminAccessToken(token) {
  let decoded;
  try {
    decoded = jwt.verify(token, env.admin.jwtSecret, (verifyOpts() as any));
  } catch {
    throw new HttpError(401, "Invalid or expired admin token");
  }
  if (decoded.use !== "admin_access" || !decoded.sub || !decoded.sid)
    throw new HttpError(401, "Invalid or expired admin token");
  return { adminId: decoded.sub, sessionId: decoded.sid, tokenVersion: decoded.tv };
}

/** `purpose`: "verify" (admin already has MFA) or "setup" (must enrol MFA first). */
export function signMfaChallenge({ adminId, tokenVersion, purpose }) {
  return (jwt.sign as any)(
    { use: "admin_mfa_challenge", purpose, tv: tokenVersion },
    env.admin.jwtSecret,
    { ...base(), subject: String(adminId), expiresIn: env.admin.mfaChallengeTtlSeconds },
  );
}

export function verifyMfaChallenge(token, expectedPurpose) {
  let decoded;
  try {
    decoded = jwt.verify(token, env.admin.jwtSecret, (verifyOpts() as any));
  } catch {
    throw new HttpError(401, "Your sign-in attempt expired. Please start again.");
  }
  if (
    decoded.use !== "admin_mfa_challenge" ||
    decoded.purpose !== expectedPurpose ||
    !decoded.sub
  )
    throw new HttpError(401, "Your sign-in attempt expired. Please start again.");
  return { adminId: decoded.sub, tokenVersion: decoded.tv };
}
