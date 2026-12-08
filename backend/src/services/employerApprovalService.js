import Employer from "../models/Employer.js";
import Setting from "../models/Setting.js";
import { HttpError } from "../utils/httpError.js";
import { jobPostingBlock } from "../utils/employerApproval.js";

/** Status for a newly registered employer, following moderation.requireApprovalForNewEmployers. */
export async function newEmployerStatus() {
  try {
    const setting = await Setting.findOne({ key: "platform" })
      .select("moderation.requireApprovalForNewEmployers")
      .lean();
    return setting?.moderation?.requireApprovalForNewEmployers === true ? "pending" : "active";
  } catch {
    return "active";
  }
}

/** Throws 403 when the employer is waiting for approval or was rejected. */
export async function assertEmployerCanPostJobs(employerId) {
  const employer = await Employer.findById(employerId).select("status rejectionReason").lean();
  const block = jobPostingBlock(employer);
  if (block)
    throw new HttpError(403, block.message, {
      code: "EMPLOYER_NOT_APPROVED",
      accountStatus: block.status,
    });
}

/** What the employer dashboard banner needs; nothing about admins. */
export async function getEmployerAccount(employerId) {
  const e = await Employer.findById(employerId)
    .select("status verified rejectionReason")
    .lean();
  const status = ["pending", "rejected", "suspended"].includes(e?.status) ? e.status : "active";
  return {
    status,
    verified: e?.verified === true,
    rejectionReason: status === "rejected" ? e?.rejectionReason || "" : "",
  };
}
