import { HttpError } from "../utils/httpError.js";
import { normalizeEmail } from "./authValidators.js";
import { isRecoveryCodeShape } from "../utils/adminCrypto.js";

const isString = (v) => typeof v === "string";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OBJECT_ID = /^[a-f\d]{24}$/i;

export { normalizeEmail };

export function validateAdminLogin({ email, password }: any = {}) {
  if (!email || !password) throw new HttpError(400, "Email and password required");
  if (
    !isString(email) ||
    !isString(password) ||
    email.length > 254 ||
    password.length > 200 ||
    !EMAIL.test(email.trim())
  )
    throw new HttpError(400, "Invalid email or password");
}

export function validateChallengeToken(challengeToken) {
  if (!isString(challengeToken) || challengeToken.length < 20 || challengeToken.length > 2000)
    throw new HttpError(400, "Sign-in session missing. Please start again.");
}

export function validateTotpCode(code) {
  if (!isString(code) || !/^\d{6}$/.test(code.trim()))
    throw new HttpError(400, "Enter the 6-digit code from your authenticator app");
}

/** Exactly one of `code` (TOTP) or `recoveryCode` must be supplied, as strings. */
export function validateMfaVerify({ challengeToken, code, recoveryCode }: any = {}) {
  validateChallengeToken(challengeToken);
  const hasCode = code !== undefined && code !== null && code !== "";
  const hasRecovery = recoveryCode !== undefined && recoveryCode !== null && recoveryCode !== "";
  if (hasCode === hasRecovery)
    throw new HttpError(400, "Provide either an authenticator code or a recovery code");
  if (hasCode) validateTotpCode(code);
  else if (!isRecoveryCodeShape(recoveryCode))
    throw new HttpError(400, "Enter a valid recovery code");
}

export function validateObjectId(id) {
  if (!isString(id) || !OBJECT_ID.test(id)) throw new HttpError(400, "Invalid id");
}

/** Strong-password policy for admin accounts (used by the provisioning script). */
export function validateAdminPassword(password, { email = "", minLength = 12 } = {}) {
  if (!isString(password)) throw new HttpError(400, "Password is required");
  if (password.length < minLength)
    throw new HttpError(400, `Password must be at least ${minLength} characters`);
  if (Buffer.byteLength(password, "utf8") > 72)
    throw new HttpError(400, "Password must be 72 bytes or fewer (bcrypt limit)");
  if (
    !/[a-z]/.test(password) ||
    !/[A-Z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  )
    throw new HttpError(
      400,
      "Password must include upper-case, lower-case, a number and a symbol",
    );
  const local = String(email).split("@")[0].toLowerCase();
  if (local.length >= 4 && password.toLowerCase().includes(local))
    throw new HttpError(400, "Password must not contain your email name");
}

export function validateAdminProfile({ name, email }: any = {}) {
  if (!isString(name) || name.trim().length < 2 || name.trim().length > 80)
    throw new HttpError(400, "Name must be between 2 and 80 characters");
  if (!isString(email) || email.length > 254 || !EMAIL.test(email.trim()))
    throw new HttpError(400, "Enter a valid email address");
}
