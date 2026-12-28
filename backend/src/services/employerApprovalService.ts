import mongoose from "mongoose";
import Employer from "../models/Employer.js";
import Setting from "../models/Setting.js";
import { HttpError } from "../utils/httpError.js";
import { jobPostingBlock } from "../utils/employerApproval.js";
import { effectiveVerificationStatus, verificationActionBlock } from "../utils/profileVerification.js";

/** Status for a newly registered employer, following moderation.requireApprovalForNewEmployers. */
export async function newEmployerStatus() {
  try {
    const setting = await (Setting as any).findOne({ key: "platform" })
      .select("moderation.requireApprovalForNewEmployers")
      .lean();
    return setting?.moderation?.requireApprovalForNewEmployers === false ? "active" : "pending";
  } catch {
    return "pending";
  }
}

/** Throws 403 when the employer is waiting for approval/verification or was rejected. */
export async function assertEmployerCanPostJobs(employerId) {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return;
  if (!mongoose.isValidObjectId(employerId)) {
    throw new HttpError(403, "Your employer profile is pending admin verification.", {
      code: "EMPLOYER_NOT_APPROVED",
      accountStatus: "pending",
    });
  }
  const employer = await (Employer as any).findById(employerId)
    .select("status verified verificationStatus rejectionReason verificationNotes verificationMissingFields verificationSubmittedAt")
    .lean();
  const verificationStatus = effectiveVerificationStatus(employer, "employer");
  const block = jobPostingBlock(employer) || verificationActionBlock(employer, "employer");
  if (block)
    throw new HttpError(403, block.message, {
      code: "EMPLOYER_NOT_APPROVED",
      accountStatus: block.status,
      verificationStatus,
      submitted: Boolean(employer?.verificationSubmittedAt),
      rejectionReason: verificationStatus === "rejected" ? employer?.rejectionReason || "" : "",
      notes: employer?.verificationNotes || "",
      missingFields: Array.isArray(employer?.verificationMissingFields) ? employer.verificationMissingFields : [],
    });
}

/** What the employer dashboard banner needs; nothing about admins. */
export async function getEmployerAccount(employerId) {
  const e = await (Employer as any).findById(employerId)
    .select("status verified verificationStatus rejectionReason verificationNotes verificationMissingFields verificationSubmittedAt verificationReviewedAt")
    .lean();
  const status = ["pending", "rejected", "suspended"].includes(e?.status) ? e.status : "active";
  const verificationStatus = effectiveVerificationStatus(e, "employer");
  return {
    status,
    verified: e?.verified === true || verificationStatus === "approved",
    verificationStatus,
    rejectionReason: status === "rejected" || verificationStatus === "rejected" ? e?.rejectionReason || "" : "",
    verificationNotes: e?.verificationNotes || "",
    verificationMissingFields: Array.isArray(e?.verificationMissingFields) ? e.verificationMissingFields : [],
    verificationSubmittedAt: e?.verificationSubmittedAt || null,
    verificationReviewedAt: e?.verificationReviewedAt || null,
  };
}
