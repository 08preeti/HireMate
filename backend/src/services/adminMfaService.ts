import { hashPassword, verifyPassword } from "../utils/password.js";
import Admin from "../models/Admin.js";
import { ADMIN_ACTIVITY } from "../models/AdminLoginActivity.js";
import { env } from "../config/env.js";
import { ADMIN_STATUS } from "../constants/adminRoles.js";
import { HttpError } from "../utils/httpError.js";
import {
  buildOtpAuthUri,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  verifyTotp,
} from "../utils/adminCrypto.js";
import { verifyMfaChallenge } from "../utils/adminToken.js";
import { logAdminActivity } from "./adminActivityService.js";
import {
  ADMIN_SECRET_FIELDS,
  completeAdminLogin,
  isLocked,
  registerAdminFailure,
} from "./adminAuthService.js";

const EXPIRED = "Your sign-in attempt expired. Please start again.";
const INVALID_CODE = "Invalid verification code";
const LOCKED = `Too many failed attempts. Please try again in ${env.admin.lockoutMinutes} minutes.`;

/** Resolves the admin a pending MFA challenge belongs to, re-checking status / lock / token version. */
export async function loadAdminForChallenge(challengeToken, purpose) {
  const { adminId, tokenVersion } = verifyMfaChallenge(challengeToken, purpose);
  const admin = await (Admin as any).findById(adminId).select(ADMIN_SECRET_FIELDS);
  if (!admin || admin.status !== ADMIN_STATUS.ACTIVE || admin.tokenVersion !== tokenVersion)
    throw new HttpError(401, EXPIRED);
  if (isLocked(admin)) throw new HttpError(429, LOCKED);
  return admin;
}

/** Loads a signed-in admin with the secret fields (for the authenticated MFA endpoints). */
export const loadAdminWithSecrets = (adminId) =>
  (Admin as any).findById(adminId).select(ADMIN_SECRET_FIELDS);

/** Verifies a TOTP code AND records its time step atomically so it can never be replayed. */
export async function consumeTotp(admin, code) {
  if (!admin.mfa?.secretEnc) return false;
  const step = verifyTotp(decryptSecret(admin.mfa.secretEnc), code.trim(), {
    lastUsedStep: admin.mfa.lastUsedStep ?? 0,
  });
  if (step === null) return false;
  const res = await (Admin as any).updateOne(
    { _id: admin._id, "mfa.lastUsedStep": { $lt: step } },
    { $set: { "mfa.lastUsedStep": step } },
  );
  return res.modifiedCount === 1;
}

export async function consumeRecoveryCode(admin, input) {
  const normalized = normalizeRecoveryCode(input);
  for (const rc of admin.recoveryCodes || []) {
    if (rc.usedAt) continue;
    if (await verifyPassword(normalized, rc.hash)) {
      const res = await (Admin as any).updateOne(
        {
          _id: admin._id,
          recoveryCodes: { $elemMatch: { _id: rc._id, usedAt: { $exists: false } } },
        },
        { $set: { "recoveryCodes.$.usedAt": new Date() } },
      );
      return res.modifiedCount === 1; // false → someone else used it first
    }
  }
  return false;
}

const hashRecoveryCodes = (codes) =>
  Promise.all(
    codes.map(async (c) => ({
      hash: await hashPassword(normalizeRecoveryCode(c)),
    })),
  );

/** Step 2 of sign-in for admins who already have MFA: TOTP code OR a one-time recovery code. */
export async function verifyMfaLogin({ challengeToken, code, recoveryCode }, ctx) {
  const admin = await loadAdminForChallenge(challengeToken, "verify");
  if (!admin.mfa.enabled || !admin.mfa.secretEnc) throw new HttpError(401, EXPIRED);

  const usingRecovery = !code;
  const ok = usingRecovery
    ? await consumeRecoveryCode(admin, recoveryCode)
    : await consumeTotp(admin, code);

  if (!ok) {
    const locked = await registerAdminFailure(
      admin,
      ctx,
      ADMIN_ACTIVITY.MFA_FAILED,
      usingRecovery ? "Invalid recovery code" : "Invalid authenticator code",
    );
    throw new HttpError(locked ? 429 : 401, locked ? LOCKED : INVALID_CODE);
  }

  const result: any = await completeAdminLogin(admin, ctx, { mfaVerified: true });
  if (usingRecovery) {
    await logAdminActivity(({
      admin,
      event: ADMIN_ACTIVITY.RECOVERY_USED,
      sessionId: result.tokens.session._id,
      ctx,
    } as any));
    const fresh = await (Admin as any).findById(admin._id).select("+recoveryCodes");
    result.remainingRecoveryCodes = fresh.recoveryCodes.filter((c) => !c.usedAt).length;
  }
  return result;
}

/**
 * Returns the TOTP secret for enrolment. An unconfirmed pending secret is reused, so retrying
 * sign-in or reloading the page never invalidates the entry already in the authenticator app.
 * A new secret is generated only when none is pending (or the stored one cannot be read).
 */
export async function beginMfaSetup(admin) {
  if (admin.mfa.enabled) throw new HttpError(409, "MFA is already enabled");

  let secret = null;
  if (admin.mfa.pendingSecretEnc) {
    try {
      secret = decryptSecret(admin.mfa.pendingSecretEnc);
    } catch {
      secret = null;
    }
  }
  if (!secret) {
    secret = generateTotpSecret();
    await (Admin as any).updateOne(
      { _id: admin._id },
      { $set: { "mfa.pendingSecretEnc": encryptSecret(secret) } },
    );
  }
  return {
    secret,
    otpauthUri: buildOtpAuthUri({
      secret,
      email: admin.email,
      issuer: env.admin.mfaIssuer,
    }),
  };
}

/** Confirms the first code, switches MFA on and issues the one-time recovery codes. */
export async function confirmMfaSetup(admin, code, ctx) {
  if (admin.mfa.enabled) throw new HttpError(409, "MFA is already enabled");
  if (!admin.mfa.pendingSecretEnc)
    throw new HttpError(400, "Start MFA setup first");

  const step = verifyTotp(decryptSecret(admin.mfa.pendingSecretEnc), code.trim());
  if (step === null) {
    const locked = await registerAdminFailure(
      admin,
      ctx,
      ADMIN_ACTIVITY.MFA_FAILED,
      "Invalid code during MFA setup",
    );
    throw new HttpError(locked ? 429 : 401, locked ? LOCKED : INVALID_CODE);
  }

  const recoveryCodes = generateRecoveryCodes();
  const res = await (Admin as any).updateOne(
    { _id: admin._id, "mfa.enabled": false },
    {
      $set: {
        "mfa.enabled": true,
        "mfa.secretEnc": admin.mfa.pendingSecretEnc,
        "mfa.lastUsedStep": step,
        "mfa.enabledAt": new Date(),
        recoveryCodes: await hashRecoveryCodes(recoveryCodes),
      },
      $unset: { "mfa.pendingSecretEnc": "" },
    },
  );
  if (res.modifiedCount !== 1) throw new HttpError(409, "MFA is already enabled");

  await logAdminActivity(({ admin, event: ADMIN_ACTIVITY.MFA_ENABLED, ctx } as any));
  return { recoveryCodes };
}

/** Replaces all recovery codes. Needs a valid current authenticator code. */
export async function regenerateRecoveryCodes(admin, code, ctx) {
  if (!admin.mfa.enabled) throw new HttpError(409, "MFA is not enabled");
  if (!(await consumeTotp(admin, code))) {
    await registerAdminFailure(
      admin,
      ctx,
      ADMIN_ACTIVITY.MFA_FAILED,
      "Invalid code when regenerating recovery codes",
    );
    throw new HttpError(401, INVALID_CODE);
  }
  const recoveryCodes = generateRecoveryCodes();
  await (Admin as any).updateOne(
    { _id: admin._id },
    { $set: { recoveryCodes: await hashRecoveryCodes(recoveryCodes) } },
  );
  await logAdminActivity(({ admin, event: ADMIN_ACTIVITY.RECOVERY_REGENERATED, ctx } as any));
  return { recoveryCodes };
}
