import {
  hashPassword,
  verifyPassword,
  isLegacyHash,
} from "../utils/password.js";
import Admin from "../models/Admin.js";
import { ADMIN_ACTIVITY } from "../models/AdminLoginActivity.js";
import { env } from "../config/env.js";
import {
  ADMIN_ACCOUNT_TYPES,
  ADMIN_STATUS,
  effectivePermissions,
} from "../constants/adminRoles.js";
import { HttpError } from "../utils/httpError.js";
import { signMfaChallenge } from "../utils/adminToken.js";
import { normalizeEmail } from "../validators/adminAuthValidators.js";
import { logAdminActivity } from "./adminActivityService.js";
import { createAdminSession } from "./adminSessionService.js";
import { getSecurityPolicy } from "./adminSettingsRuntime.js";

// Fields that are `select: false` on the model and needed during sign-in.
export const ADMIN_SECRET_FIELDS =
  "+passwordHash +mfa.secretEnc +mfa.pendingSecretEnc +recoveryCodes";

const INVALID_CREDENTIALS = "Invalid email or password";
const LOCKED_MESSAGE = `Too many failed attempts. Please try again in ${env.admin.lockoutMinutes} minutes.`;

let dummyHashPromise;
// Compared against when the email is unknown so timing does not reveal which emails exist.
const dummyHash = () =>
  (dummyHashPromise ||= hashPassword("not-a-real-admin-password"));

export const isLocked = (admin) =>
  !!admin.lockedUntil && admin.lockedUntil.getTime() > Date.now();

/** The only shape of an Admin ever sent to a browser. */
export const publicAdmin = (admin) => ({
  id: String(admin._id),
  name: admin.name,
  email: admin.email,
  accountType: admin.accountType,
  status: admin.status,
  permissions: effectivePermissions(admin),
  mfaEnabled: !!admin.mfa?.enabled,
  lastLoginAt: admin.lastLoginAt ?? null,
  createdAt: admin.createdAt,
});

/** Counts a failed password / MFA attempt and locks the account after too many. Returns true if now locked. */
export async function registerAdminFailure(admin, ctx, event, reason) {
  const updated = await (Admin as any).findOneAndUpdate(
    { _id: admin._id },
    { $inc: { failedLoginAttempts: 1 } },
    { new: true },
  );
  await logAdminActivity({ admin, event, reason, ctx } as any);
  const policy = await getSecurityPolicy();
  if (
    updated &&
    updated.failedLoginAttempts >= policy.maxLoginAttemptsPer15Minutes
  ) {
    await (Admin as any).updateOne(
      { _id: admin._id },
      {
        $set: {
          lockedUntil: new Date(Date.now() + env.admin.lockoutMinutes * 60_000),
          failedLoginAttempts: 0,
        },
      },
    );
    await logAdminActivity({
      admin,
      event: ADMIN_ACTIVITY.LOGIN_LOCKED,
      reason: "Too many failed attempts",
      ctx,
    } as any);
    return true;
  }
  return false;
}

export async function completeAdminLogin(admin, ctx, { mfaVerified }) {
  await (Admin as any).updateOne(
    { _id: admin._id },
    {
      $set: {
        lastLoginAt: new Date(),
        lastLoginIp: ctx.ip,
        failedLoginAttempts: 0,
      },
      $unset: { lockedUntil: "" },
    },
  );
  const fresh = await (Admin as any).findById(admin._id);
  const tokens = await createAdminSession(fresh, { ...ctx, mfaVerified });
  await logAdminActivity({
    admin: fresh,
    event: ADMIN_ACTIVITY.LOGIN_SUCCESS,
    sessionId: tokens.session._id,
    ctx,
  } as any);
  return { stage: "authenticated", admin: publicAdmin(fresh), tokens };
}

/**
 * Step 1: email + password.
 *  - Super Admin: MFA is mandatory → returns a short-lived challenge
 *    ("mfa_setup_required" until they enrol, then "mfa_required").
 *  - Staff Admin: MFA required only once they have enabled it.
 */
export async function loginAdmin({ email, password }, ctx) {
  const normalized = normalizeEmail(email);
  const admin = await (Admin as any)
    .findOne({ email: normalized })
    .select(ADMIN_SECRET_FIELDS);

  if (!admin) {
    await verifyPassword(password, await dummyHash());
    await logAdminActivity({
      email: normalized,
      event: ADMIN_ACTIVITY.LOGIN_FAILED,
      reason: "Unknown account",
      ctx,
    } as any);
    throw new HttpError(401, INVALID_CREDENTIALS);
  }

  if (isLocked(admin)) {
    await logAdminActivity({
      admin,
      event: ADMIN_ACTIVITY.LOGIN_LOCKED,
      reason: "Sign-in attempted while locked",
      ctx,
    } as any);
    throw new HttpError(429, LOCKED_MESSAGE);
  }

  const passwordOk = await verifyPassword(password, admin.passwordHash);
  if (!passwordOk) {
    const locked = await registerAdminFailure(
      admin,
      ctx,
      ADMIN_ACTIVITY.LOGIN_FAILED,
      "Wrong password",
    );
    throw locked
      ? new HttpError(429, LOCKED_MESSAGE)
      : new HttpError(401, INVALID_CREDENTIALS);
  }

  if (admin.status !== ADMIN_STATUS.ACTIVE) {
    await logAdminActivity({
      admin,
      event: ADMIN_ACTIVITY.LOGIN_DISABLED,
      reason: "Disabled account",
      ctx,
    } as any);
    throw new HttpError(403, "This admin account has been disabled");
  }

  if (isLegacyHash(admin.passwordHash) && Admin.db?.readyState === 1)
    // Not awaited: a failed upgrade must never block sign-in.
    void hashPassword(password)
      .then((h) =>
        (Admin as any).updateOne({ _id: admin._id }, { passwordHash: h }),
      )
      .catch((err) => console.error("Password rehash failed:", err.message));

  const mfaRequired =
    admin.accountType === ADMIN_ACCOUNT_TYPES.SUPER_ADMIN ||
    admin.mfa.enabled ||
    (await getSecurityPolicy()).enforceMfaForAdmins;

  if (!mfaRequired)
    return completeAdminLogin(admin, ctx, { mfaVerified: false });

  const purpose = admin.mfa.enabled ? "verify" : "setup";
  return {
    stage: admin.mfa.enabled ? "mfa_required" : "mfa_setup_required",
    challengeToken: signMfaChallenge({
      adminId: admin._id,
      tokenVersion: admin.tokenVersion,
      purpose,
    }),
  };
}
