import Employer from "../models/Employer.js";
import { HttpError } from "../utils/httpError.js";
import { cleanEmployerProfile } from "../validators/employerProfileValidators.js";

const FIELDS = [
  "companyName",
  "email",
  "contactName",
  "phone",
  "city",
  "state",
  "verified",
  "status",
];

/** What the employer is allowed to see about their own account. */
export function shapeProfile(employer) {
  const out: any = { _id: employer._id };
  for (const key of FIELDS) out[key] = employer[key] ?? (key === "verified" ? false : "");
  out.status = employer.status || "active";
  return out;
}

export async function getEmployerProfile(employerId) {
  const employer = await (Employer as any).findById(employerId).select("-password");
  if (!employer) throw new HttpError(404, "Employer not found");
  return shapeProfile(employer);
}

export async function updateEmployerProfile(employerId, body) {
  const changes = cleanEmployerProfile(body);
  const employer = await (Employer as any).findByIdAndUpdate(
    employerId,
    { $set: changes },
    { new: true, runValidators: true },
  ).select("-password");
  if (!employer) throw new HttpError(404, "Employer not found");
  return shapeProfile(employer);
}