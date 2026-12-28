import { env } from "../config/env.js";
import { ADMIN_ACTIVITY } from "../models/AdminLoginActivity.js";
import { HttpError, sendError } from "../utils/httpError.js";
import {
  validateAdminLogin,
  validateChallengeToken,
  validateMfaVerify,
  validateObjectId,
  validateTotpCode,
} from "../validators/adminAuthValidators.js";
import {
  logAdminActivity,
  listAdminActivity,
  requestContext,
} from "../services/adminActivityService.js";
import { completeAdminLogin, loginAdmin, publicAdmin } from "../services/adminAuthService.js";
import { recoverSuperAdminPassword } from "../services/adminRecoveryService.js";
import {
  beginMfaSetup,
  confirmMfaSetup,
  loadAdminForChallenge,
  loadAdminWithSecrets,
  regenerateRecoveryCodes,
  verifyMfaLogin,
} from "../services/adminMfaService.js";
import {
  listAdminSessions,
  parseRefreshToken,
  revokeAllSessions,
  revokeOtherSessions,
  revokeOwnSession,
  revokeSessionById,
  rotateAdminSession,
} from "../services/adminSessionService.js";
import AdminSession from "../models/AdminSession.js";
import {
  assertAdminCsrf,
  readAdminCookie,
  resolveAdminFromRequest,
} from "../middleware/adminAuth.js";

const { cookies } = env.admin;

const baseCookie = () => ({
  httpOnly: true,
  secure: cookies.secure,
  sameSite: cookies.sameSite,
  domain: cookies.domain,
});

// Access cookie is only ever sent to /api/admin/*; refresh cookie only to /api/admin/auth/*.
const ACCESS_PATH = "/api/admin";
const REFRESH_PATH = "/api/admin/auth";

function setAuthCookies(res, tokens) {
  res.cookie(cookies.access, tokens.accessToken, {
    ...baseCookie(),
    path: ACCESS_PATH,
    expires: tokens.accessExpiresAt,
  });
  res.cookie(cookies.refresh, tokens.refreshToken, {
    ...baseCookie(),
    path: REFRESH_PATH,
    expires: tokens.refreshExpiresAt,
  });
}

function clearAuthCookies(res) {
  res.clearCookie(cookies.access, { ...baseCookie(), path: ACCESS_PATH });
  res.clearCookie(cookies.refresh, { ...baseCookie(), path: REFRESH_PATH });
}

/** JSON for a completed sign-in. Tokens go in cookies; only the CSRF token and the profile are in the body. */
function sessionResponse(res, result) {
  setAuthCookies(res, result.tokens);
  return res.json({
    stage: "authenticated",
    admin: result.admin,
    csrfToken: result.tokens.csrfToken,
    accessTokenExpiresAt: result.tokens.accessExpiresAt,
    ...(result.remainingRecoveryCodes !== undefined && {
      remainingRecoveryCodes: result.remainingRecoveryCodes,
    }),
    ...(result.recoveryCodes && { recoveryCodes: result.recoveryCodes }),
  });
}

export async function login(req, res) {
  try {
    validateAdminLogin(req.body);
    const result: any = await loginAdmin(req.body, requestContext(req));
    if (result.stage === "authenticated") return sessionResponse(res, result);
    return res.json({ stage: result.stage, challengeToken: result.challengeToken });
  } catch (err) {
    sendError(res, err, "Server error during admin sign-in");
  }
}

export async function verifyMfa(req, res) {
  try {
    validateMfaVerify(req.body);
    const result = await verifyMfaLogin(req.body, requestContext(req));
    return sessionResponse(res, result);
  } catch (err) {
    sendError(res, err, "Server error during verification");
  }
}

/**
 * MFA enrolment can be reached two ways:
 *  • during first sign-in, with the short-lived `challengeToken` ("mfa_setup_required");
 *  • while signed in (Staff Admins opting in), with the session cookie + CSRF token.
 */
async function resolveSetupActor(req) {
  if (req.body?.challengeToken !== undefined) {
    validateChallengeToken(req.body.challengeToken);
    return { admin: await loadAdminForChallenge(req.body.challengeToken, "setup"), viaChallenge: true };
  }
  const { admin, session } = await resolveAdminFromRequest(req);
  assertAdminCsrf(req, session);
  return { admin: await loadAdminWithSecrets(admin._id), viaChallenge: false };
}

export async function mfaSetupBegin(req, res) {
  try {
    const { admin } = await resolveSetupActor(req);
    res.json(await beginMfaSetup(admin));
  } catch (err) {
    sendError(res, err, "Could not start MFA setup");
  }
}

export async function mfaSetupConfirm(req, res) {
  try {
    validateTotpCode(req.body?.code);
    const ctx = requestContext(req);
    const { admin, viaChallenge } = await resolveSetupActor(req);
    const { recoveryCodes } = await confirmMfaSetup(admin, req.body.code, ctx);

    if (!viaChallenge) return res.json({ stage: "mfa_enabled", recoveryCodes });

    // First-time enrolment completes the sign-in.
    const result = await completeAdminLogin(admin, ctx, { mfaVerified: true });
    return sessionResponse(res, { ...result, recoveryCodes });
  } catch (err) {
    sendError(res, err, "Could not confirm MFA setup");
  }
}

export async function regenerateCodes(req, res) {
  try {
    validateTotpCode(req.body?.code);
    const admin = await loadAdminWithSecrets(req.admin._id);
    res.json(await regenerateRecoveryCodes(admin, req.body.code, requestContext(req)));
  } catch (err) {
    sendError(res, err, "Could not regenerate recovery codes");
  }
}

/** Silent session restore + refresh-token rotation (the SPA calls this on page load and after a 401). */
export async function refresh(req, res) {
  try {
    const result = await rotateAdminSession(
      readAdminCookie(req, cookies.refresh),
      requestContext(req),
    );
    setAuthCookies(res, result);
    res.json({
      stage: "authenticated",
      admin: publicAdmin(result.admin),
      csrfToken: result.csrfToken,
      accessTokenExpiresAt: result.accessExpiresAt,
    });
  } catch (err: any) {
    if (err instanceof HttpError && (err as any).status === 401) clearAuthCookies(res);
    sendError(res, err, "Could not refresh the session");
  }
}

export async function logout(req, res) {
  try {
    const ctx = requestContext(req);
    const parsed = parseRefreshToken(readAdminCookie(req, cookies.refresh));
    if (parsed) {
      const session = await (AdminSession as any).findById(parsed.sid);
      if (session && !session.revokedAt) {
        await revokeSessionById(session._id, "logout");
        await logAdminActivity(({
          admin: { _id: session.admin },
          event: ADMIN_ACTIVITY.LOGOUT,
          sessionId: session._id,
          ctx,
        } as any));
      }
    }
    clearAuthCookies(res);
    res.json({ success: true });
  } catch (err) {
    clearAuthCookies(res);
    sendError(res, err, "Server error during sign-out");
  }
}

export function me(req, res) {
  res.json({
    admin: publicAdmin(req.admin),
    session: {
      id: String(req.adminSession._id),
      createdAt: req.adminSession.createdAt,
      expiresAt: req.adminSession.expiresAt,
    },
  });
}

export async function sessions(req, res) {
  try {
    res.json({ sessions: await listAdminSessions(req.admin._id, req.adminSession._id) });
  } catch (err) {
    sendError(res, err, "Could not load sessions");
  }
}

export async function revokeSession(req, res) {
  try {
    validateObjectId(req.params.id);
    const revoked = await revokeOwnSession(req.admin._id, req.params.id, requestContext(req));
    if (!revoked) throw new HttpError(404, "Session not found");
    if (String(req.params.id) === String(req.adminSession._id)) clearAuthCookies(res);
    res.json({ success: true });
  } catch (err) {
    sendError(res, err, "Could not revoke the session");
  }
}

export async function revokeOthers(req, res) {
  try {
    const count = await revokeOtherSessions(
      req.admin._id,
      req.adminSession._id,
      requestContext(req),
    );
    res.json({ success: true, revoked: count });
  } catch (err) {
    sendError(res, err, "Could not revoke sessions");
  }
}

export async function revokeAll(req, res) {
  try {
    const count = await revokeAllSessions(req.admin._id, requestContext(req));
    clearAuthCookies(res);
    res.json({ success: true, revoked: count });
  } catch (err) {
    sendError(res, err, "Could not revoke sessions");
  }
}

export async function activity(req, res) {
  try {
    res.json({ activity: await listAdminActivity(req.admin._id) });
  } catch (err) {
    sendError(res, err, "Could not load activity");
  }
}

/**
 * Public (pre-session) Super Admin password recovery. Needs the single-use token the server operator
 * generated with `npm run admin:recover`. It never sets cookies or signs anyone in.
 */
export async function recover(req, res) {
  try {
    const out = await recoverSuperAdminPassword(req.body || {}, requestContext(req));
    clearAuthCookies(res);
    res.json({
      success: true,
      message: "Password reset. Every session was signed out. Sign in with your new password and your authenticator.",
      sessionsRevoked: out.sessionsRevoked,
    });
  } catch (err) {
    sendError(res, err, "Could not recover the account");
  }
}
