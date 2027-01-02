import { createHash, randomBytes } from "node:crypto";
import { env } from "../config/env.js";
import { sendPasswordResetEmail } from "./emailService.js";
import {
  hashPassword,
  verifyPassword,
  isLegacyHash,
} from "../utils/password.js";
import Employer from "../models/Employer.js";
import { HttpError } from "../utils/httpError.js";
import { signEmployerToken } from "../utils/token.js";
import {
  accountSuspendedError,
  isAccountSuspended,
} from "../utils/accountStatus.js";
import { ROLES } from "../constants/roles.js";
import { normalizeEmail } from "../validators/authValidators.js";
import { newEmployerStatus } from "./employerApprovalService.js";
import { ensureEmployerFreeSubscription } from "./employerSubscriptionService.js";

const CASE_INSENSITIVE = { locale: "en", strength: 2 };
const findByEmail = (email) =>
  (Employer as any).findOne({ email }).collation(CASE_INSENSITIVE);

const session = (employer) => ({
  token: signEmployerToken(employer),
  employer: {
    _id: employer._id,
    companyName: employer.companyName,
    email: employer.email,
    status: employer.status || "active",
    photo: employer.photo || "",
    verified: employer.verified === true,
    verificationStatus:
      employer.verificationStatus ||
      (employer.status === "pending"
        ? "pending"
        : employer.status === "rejected"
          ? "rejected"
          : "approved"),
  },
});

export async function registerEmployer({
  companyName,
  email: rawEmail,
  password,
}) {
  const email = normalizeEmail(rawEmail);
  if (await findByEmail(email))
    throw new HttpError(400, "Email already registered");

  const hashedPassword = await hashPassword(password);
  const initialStatus = await newEmployerStatus();
  const now = new Date();
  let employer;
  try {
    employer = await (Employer as any).create({
      companyName: companyName.trim(),
      email,
      password: hashedPassword,
      status: initialStatus,
      verified: false,
      ...(initialStatus === "pending" && {
        verificationStatus: "pending",
        verificationHistory: [
          {
            event: "registered",
            status: "pending",
            note: "New employer account registered — pending profile verification",
            actorType: "employer",
            at: now,
          },
        ],
      }),
    });
  } catch (err) {
    if (err.code === 11000)
      throw new HttpError(400, "Email already registered");
    throw err;
  }
  await ensureEmployerFreeSubscription(employer._id).catch(() => {});
  return session(employer);
}

export async function loginEmployer({ email: rawEmail, password }) {
  const employer = await findByEmail(normalizeEmail(rawEmail));
  if (!employer) throw new HttpError(401, "Invalid credentials");

  const isMatch = await verifyPassword(password, employer.password);
  if (!isMatch) throw new HttpError(401, "Invalid credentials");

  if (isAccountSuspended(employer))
    throw accountSuspendedError(employer, ROLES.EMPLOYER);

  if (isLegacyHash(employer.password) && Employer.db?.readyState === 1)
    // Not awaited: a failed upgrade must never block sign-in.
    void hashPassword(password)
      .then((h) =>
        (Employer as any).updateOne({ _id: employer._id }, { password: h }),
      )
      .catch((err) => console.error("Password rehash failed:", err.message));

  await ensureEmployerFreeSubscription(employer._id).catch(() => {});
  return session(employer);
}

const RESET_TTL_MS = 30 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

/** Says nothing about whether the email belongs to an account. */
export async function requestPasswordReset(rawEmail: string) {
  const employer = await findByEmail(normalizeEmail(rawEmail));
  if (!employer) return;

  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  // One conditional write, so repeated requests cannot flood the inbox.
  const result = await (Employer as any).updateOne(
    {
      _id: employer._id,
      $or: [
        { passwordResetExpires: null },
        {
          passwordResetExpires: {
            $lte: new Date(now + RESET_TTL_MS - RESEND_COOLDOWN_MS),
          },
        },
      ],
    },
    {
      passwordResetHash: sha256(token),
      passwordResetExpires: new Date(now + RESET_TTL_MS),
    },
  );
  if (!result.modifiedCount) return;

  // The token sits after "#", which browsers never send to a server or its logs.
  const link = `${env.corsOrigins[0]}/employer-reset-password#token=${token}`;
  // Not awaited: a slow mail server would reveal that the account exists.
  void sendPasswordResetEmail(employer.email, link);
}

export async function resetPassword(token: string, password: string) {
  const hashed = await hashPassword(password);
  // Matching and clearing in one write makes the link single-use.
  const employer = await (Employer as any).findOneAndUpdate(
    {
      passwordResetHash: sha256(token),
      passwordResetExpires: { $gt: new Date() },
    },
    {
      $set: { password: hashed, passwordChangedAt: new Date() },
      $unset: { passwordResetHash: 1, passwordResetExpires: 1 },
    },
  );
  if (!employer)
    throw new HttpError(400, "This reset link is invalid or has expired");
}
