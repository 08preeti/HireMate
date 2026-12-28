import bcrypt from "bcryptjs";
import Employer from "../models/Employer.js";
import { HttpError } from "../utils/httpError.js";
import { signEmployerToken } from "../utils/token.js";
import { accountSuspendedError, isAccountSuspended } from "../utils/accountStatus.js";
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

  const hashedPassword = await bcrypt.hash(password, 10);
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

  const isMatch = await bcrypt.compare(password, employer.password);
  if (!isMatch) throw new HttpError(401, "Invalid credentials");

  if (isAccountSuspended(employer))
    throw accountSuspendedError(employer, ROLES.EMPLOYER);

  return session(employer);
}