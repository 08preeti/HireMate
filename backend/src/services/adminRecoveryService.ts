import { hashPassword, verifyPassword } from "../utils/password.js";
import Admin from "../models/Admin.js";
import AdminRecoveryToken from "../models/AdminRecoveryToken.js";
import { ADMIN_ACTIVITY } from "../models/AdminLoginActivity.js";
import { ADMIN_ACCOUNT_TYPES, ADMIN_STATUS } from "../constants/adminRoles.js";
import { HttpError } from "../utils/httpError.js";
import {
  randomToken,
  safeEqualHex,
  sha256,
  isRecoveryCodeShape,
} from "../utils/adminCrypto.js";
import {
  normalizeEmail,
  validateAdminPassword,
  validateTotpCode,
} from "../validators/adminAuthValidators.js";
import { logAdminActivity } from "./adminActivityService.js";
import { recordAudit } from "./adminAuditService.js";
import { revokeAllSessions } from "./adminSessionService.js";
import { getSecurityPolicy } from "./adminSettingsRuntime.js";
import {
  ADMIN_SECRET_FIELDS,
  registerAdminFailure,
} from "./adminAuthService.js";
import { consumeRecoveryCode, consumeTotp } from "./adminMfaService.js";

// Super Admin password recovery.
//
// Why not a public "forgot password" link? There is no email service, and the Super Admin is the
// one account that must never be resettable by anyone who can merely reach the website. So
// recovery needs PROOF OF SERVER ACCESS: the operator runs `npm run admin:recover` on the server,
// which prints a single-use token (shown once, valid RECOVERY_TTL_MINUTES). The Super Admin then
// submits that token + a new password on /admin/recover.
//
// What this deliberately does NOT do - so MFA and session security hold:
//   * it never disables, resets or bypasses MFA: when MFA is enabled the form also needs a current
//     authenticator code (or an unused recovery code), checked with the same replay protection and
//     failed-attempt lockout as sign-in;
//   * it never signs anyone in - the admin signs in normally afterwards (password + MFA);
//   * it revokes EVERY existing session and bumps tokenVersion, so a stolen session or refresh token
//     dies the moment the password changes;
//   * the token is stored hashed, expires, locks after MAX_TOKEN_ATTEMPTS wrong guesses and is
//     single-use (atomic delete); every step is audit-logged.

export const RECOVERY_TTL_MINUTES = 15;
export const MAX_TOKEN_ATTEMPTS = 5;

const GENERIC_FAILURE =
  "Recovery failed. Check the email, token and codes, or ask the server operator for a new recovery token.";
const fail = () => new HttpError(400, GENERIC_FAILURE);

const superAdminFilter = { accountType: ADMIN_ACCOUNT_TYPES.SUPER_ADMIN };

/** Operator side: create (or replace) the single outstanding token. Returns the plain token ONCE. */
export async function issueRecoveryToken({ host = "cli" } = {}) {
  const admin = await (Admin as any).findOne(superAdminFilter);
  if (!admin)
    throw new Error(
      "No Super Admin exists yet. Run `npm run admin:create` first.",
    );
  if (admin.status !== ADMIN_STATUS.ACTIVE)
    throw new Error("The Super Admin account is disabled.");

  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + RECOVERY_TTL_MINUTES * 60_000);
  await (AdminRecoveryToken as any).findOneAndUpdate(
    { admin: admin._id },
    {
      $set: {
        tokenHash: sha256(token),
        attempts: 0,
        expiresAt,
        issuedFromHost: String(host).slice(0, 120),
      },
    },
    { upsert: true, new: true },
  );

  const ctx = { ip: "server-cli", userAgent: "npm run admin:recover" };
  await logAdminActivity({
    admin,
    event: ADMIN_ACTIVITY.RECOVERY_TOKEN_ISSUED,
    reason: `Expires in ${RECOVERY_TTL_MINUTES} minutes`,
    ctx,
  } as any);
  await recordAudit({
    adminId: admin._id,
    actorName: "Server operator",
    actorEmail: "operator@server.local",
    action: "admin.recovery_issued",
    module: "account",
    targetType: "admin",
    targetId: admin._id,
    targetLabel: admin.name,
    details: { expiresAt },
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  } as any);
  return {
    token,
    expiresAt,
    email: admin.email,
    mfaEnabled: admin.mfa?.enabled === true,
  };
}

/** Operator side: invalidate any outstanding token. */
export async function cancelRecoveryToken() {
  const admin = await (Admin as any).findOne(superAdminFilter);
  if (!admin) throw new Error("No Super Admin exists yet.");
  const res = await AdminRecoveryToken.deleteMany({ admin: admin._id });
  if (res.deletedCount) {
    await logAdminActivity({
      admin,
      event: ADMIN_ACTIVITY.RECOVERY_TOKEN_CANCELLED,
      ctx: { ip: "server-cli", userAgent: "npm run admin:recover" },
    } as any);
  }
  return { cancelled: res.deletedCount };
}

let dummyHash;
const dummyBcrypt = () =>
  (dummyHash ||= hashPassword("not-a-real-recovery-password"));

function validateShape({ email, token, newPassword, code, recoveryCode }) {
  const isStr = (v, max) =>
    typeof v === "string" && v.length > 0 && v.length <= max;
  if (!isStr(email, 254) || !isStr(token, 200) || !isStr(newPassword, 200))
    throw fail();
  if (token.length < 20) throw fail();
  const hasCode = code !== undefined && code !== null && code !== "";
  const hasRecovery =
    recoveryCode !== undefined && recoveryCode !== null && recoveryCode !== "";
  if (hasCode && hasRecovery)
    throw new HttpError(
      400,
      "Provide either an authenticator code or a recovery code, not both.",
    );
  if (hasCode) validateTotpCode(code);
  if (hasRecovery && !isRecoveryCodeShape(recoveryCode))
    throw new HttpError(400, "Enter a valid recovery code.");
  return { hasCode, hasRecovery };
}

/** Public side: redeem the token. Never creates a session. */
export async function recoverSuperAdminPassword(input, ctx: any = {}) {
  const { hasCode, hasRecovery } = validateShape(input);
  const { email, token, newPassword, code, recoveryCode } = input;

  // Password rules first: they say nothing about the token or account, and checking them before the
  // token and the one-time MFA code are spent means a weak password never burns either.
  const policy = await getSecurityPolicy();
  validateAdminPassword(newPassword, {
    email,
    minLength: policy.passwordMinLength,
  });

  const admin = await (Admin as any)
    .findOne({ email: normalizeEmail(email), ...superAdminFilter })
    .select(ADMIN_SECRET_FIELDS);
  const tokenDoc = admin
    ? await (AdminRecoveryToken as any).findOne({ admin: admin._id })
    : null;

  // Same amount of hashing work whether or not the account / token exists.
  if (!admin || !tokenDoc || admin.status !== ADMIN_STATUS.ACTIVE) {
    await dummyBcrypt();
    await logAdminActivity({
      admin,
      email: normalizeEmail(email),
      event: ADMIN_ACTIVITY.RECOVERY_FAILED,
      reason: "No matching account or token",
      ctx,
    } as any);
    throw fail();
  }

  if (
    tokenDoc.expiresAt <= new Date() ||
    tokenDoc.attempts >= MAX_TOKEN_ATTEMPTS
  ) {
    await AdminRecoveryToken.deleteOne({ _id: tokenDoc._id });
    await logAdminActivity({
      admin,
      event: ADMIN_ACTIVITY.RECOVERY_FAILED,
      reason: "Token expired or locked",
      ctx,
    } as any);
    throw fail();
  }

  if (!safeEqualHex(sha256(token), tokenDoc.tokenHash)) {
    const updated = await (AdminRecoveryToken as any).findOneAndUpdate(
      { _id: tokenDoc._id },
      { $inc: { attempts: 1 } },
      { new: true },
    );
    if (updated && updated.attempts >= MAX_TOKEN_ATTEMPTS)
      await AdminRecoveryToken.deleteOne({ _id: tokenDoc._id });
    await logAdminActivity({
      admin,
      event: ADMIN_ACTIVITY.RECOVERY_FAILED,
      reason: "Wrong recovery token",
      ctx,
    } as any);
    throw fail();
  }

  // MFA stays mandatory when it is enabled. (A Super Admin who never finished enrolment has no second
  // factor yet; the operator token is the proof, and enrolment is still forced at the next sign-in.)
  if (admin.mfa?.enabled) {
    if (!hasCode && !hasRecovery)
      throw new HttpError(
        400,
        "Enter a current authenticator code or an unused recovery code.",
      );
    const ok = hasCode
      ? await consumeTotp(admin, code)
      : await consumeRecoveryCode(admin, recoveryCode);
    if (!ok) {
      await (AdminRecoveryToken as any).updateOne(
        { _id: tokenDoc._id },
        { $inc: { attempts: 1 } },
      );
      await registerAdminFailure(
        admin,
        ctx,
        ADMIN_ACTIVITY.MFA_FAILED,
        "Invalid code during password recovery",
      );
      throw new HttpError(401, "Invalid verification code");
    }
  }

  if (await verifyPassword(newPassword, admin.passwordHash))
    throw new HttpError(400, "Choose a password you have not used before.");

  // Single use: whoever deletes the token first wins; a concurrent second request gets nothing.
  const consumed = await AdminRecoveryToken.deleteOne({
    _id: tokenDoc._id,
    tokenHash: tokenDoc.tokenHash,
  });
  if (consumed.deletedCount !== 1) throw fail();

  const passwordHash = await hashPassword(newPassword);
  await (Admin as any).updateOne(
    { _id: admin._id },
    {
      $set: { passwordHash, failedLoginAttempts: 0 },
      $unset: { lockedUntil: "" },
    },
  );
  // Bumps tokenVersion and revokes every session: access cookies, refresh cookies, all of them.
  const revoked = await revokeAllSessions(admin._id, ctx);

  await logAdminActivity({
    admin,
    event: ADMIN_ACTIVITY.PASSWORD_RECOVERED,
    reason: `${revoked} session(s) revoked`,
    ctx,
  } as any);
  await recordAudit({
    adminId: admin._id,
    actorName: admin.name,
    actorEmail: admin.email,
    action: "admin.password_recovered",
    module: "account",
    targetType: "admin",
    targetId: admin._id,
    targetLabel: admin.name,
    details: {
      sessionsRevoked: revoked,
      mfaChecked: admin.mfa?.enabled === true,
      mfaMethod: hasRecovery ? "recovery_code" : hasCode ? "totp" : "none",
    },
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  } as any);

  return { recovered: true, sessionsRevoked: revoked };
}
