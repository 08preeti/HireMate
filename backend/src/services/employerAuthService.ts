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

  return session(employer);
}
