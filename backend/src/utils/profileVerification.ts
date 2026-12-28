import { HttpError } from "./httpError.js";
import { effectiveEmployerStatus, REJECTION_REASON_MAX, REJECTION_REASON_MIN } from "./employerApproval.js";

export const VERIFICATION_STATUSES = Object.freeze([
  "pending",
  "more_info_requested",
  "approved",
  "rejected",
]);

export const ACCOUNT_NOT_VERIFIED_CODE = "ACCOUNT_NOT_VERIFIED";

export const GOVERNMENT_ID_TYPES = Object.freeze([
  "aadhaar",
  "pan",
  "driving_license",
  "voter_id",
  "passport",
]);

export const GOV_ID_DOC_TYPES = Object.freeze([
  "aadhaar",
  "pan",
  "driving_license",
  "voter_id",
  "passport",
  "owner_id",
  "government_id",
]);

export const WORKER_DOC_TYPES = Object.freeze([
  "aadhaar",
  "pan",
  "driving_license",
  "voter_id",
  "passport",
  "address_proof",
  "other",
]);

export const EMPLOYER_DOC_TYPES = Object.freeze([
  "owner_id",
  "aadhaar",
  "pan",
  "driving_license",
  "voter_id",
  "passport",
  "business_registration",
  "gst_certificate",
  "address_proof",
  "other",
]);

const hasText = (v, min = 1) => typeof v === "string" && v.trim().length >= min;

export function isValidPhone(phone) {
  const compact = String(phone || "").replace(/[\s-]/g, "");
  return /^\+?\d{10,15}$/.test(compact);
}

export function isValidPincode(pincode) {
  return /^\d{6}$/.test(String(pincode || "").trim());
}

/** Validates and masks a government-issued ID number. */
export function validateGovernmentId(idType, idNumber) {
  const cleanType = typeof idType === "string" ? idType.trim().toLowerCase() : "";
  if (!GOVERNMENT_ID_TYPES.includes(cleanType)) {
    throw new HttpError(400, "Choose a valid government-issued ID type (Aadhaar, PAN, Driving License, Voter ID, or Passport).");
  }
  const cleanNumber = typeof idNumber === "string" ? idNumber.replace(/[\s-]+/g, "").toUpperCase() : "";
  if (!cleanNumber) {
    throw new HttpError(400, "Enter your government-issued ID number.");
  }

  let valid = false;
  if (cleanType === "aadhaar") {
    valid = /^\d{12}$/.test(cleanNumber);
    if (!valid) throw new HttpError(400, "Aadhaar number must be exactly 12 digits.");
  } else if (cleanType === "pan") {
    valid = /^[A-Z]{5}\d{4}[A-Z]$/.test(cleanNumber);
    if (!valid) throw new HttpError(400, "PAN number must follow the 10-character format (e.g. ABCDE1234F).");
  } else if (cleanType === "driving_license") {
    valid = /^[A-Z0-9]{6,20}$/.test(cleanNumber) && /\d/.test(cleanNumber);
    if (!valid) throw new HttpError(400, "Enter a valid Driving License number (6 to 20 letters/digits).");
  } else if (cleanType === "voter_id") {
    valid = /^[A-Z0-9]{6,16}$/.test(cleanNumber) && /[A-Z]/.test(cleanNumber) && /\d/.test(cleanNumber);
    if (!valid) throw new HttpError(400, "Enter a valid Voter ID number (e.g. ABC1234567).");
  } else if (cleanType === "passport") {
    valid = /^[A-Z0-9]{7,12}$/.test(cleanNumber) && /[A-Z]/.test(cleanNumber) && /\d/.test(cleanNumber);
    if (!valid) throw new HttpError(400, "Enter a valid Passport number.");
  }

  const tail = cleanNumber.slice(-4);
  const masked =
    cleanType === "aadhaar"
      ? `XXXX-XXXX-${tail}`
      : `${"X".repeat(Math.max(4, cleanNumber.length - 4))}${tail}`;

  return { governmentIdType: cleanType, governmentIdNumber: cleanNumber, governmentIdMasked: masked };
}

const hasGovernmentIdProfile = (user) =>
  GOVERNMENT_ID_TYPES.includes(String(user?.governmentIdType || "").toLowerCase()) &&
  (hasText(user?.governmentIdMasked, 4) || hasText(user?.governmentIdNumber, 4));

const hasGovernmentIdDocument = (docs) =>
  docs.some((d) => GOV_ID_DOC_TYPES.includes(String(d?.docType || "").toLowerCase()));

/**
 * Resolves effective verification status while keeping legacy pre-verification accounts backward-compatible.
 * Accounts created directly before verification tracking existed (no `verificationStatus`) count as "approved"
 * unless an Employer explicitly has `status: "pending"` or `"rejected"`.
 */
export function effectiveVerificationStatus(user, role) {
  if (!user) return "pending";
  if (role === "employer") {
    const accStatus = effectiveEmployerStatus(user);
    if (accStatus === "pending" && user.verificationStatus === "more_info_requested") {
      return "more_info_requested";
    }
    if (accStatus === "pending") return "pending";
    if (accStatus === "rejected") return "rejected";
    if (VERIFICATION_STATUSES.includes(user.verificationStatus)) return user.verificationStatus;
    if (user.verified === true) return "approved";
    return "approved";
  }
  if (VERIFICATION_STATUSES.includes(user.verificationStatus)) return user.verificationStatus;
  if (user.verified === true) return "approved";
  return "approved";
}

/** True when the account has completed verification (or is a legacy pre-feature approved account). */
export function isAccountVerified(user, role) {
  return effectiveVerificationStatus(user, role) === "approved";
}

/**
 * Returns null when the account may perform protected role actions, otherwise `{ status, message }`.
 */
export function verificationActionBlock(user, role) {
  const status = effectiveVerificationStatus(user, role);
  if (status === "approved") return null;
  const label = role === "employer" ? "employer" : "worker";
  if (status === "more_info_requested") {
    const notes = String(user?.verificationNotes || "").trim();
    return {
      status,
      message: `More information is required to verify your ${label} profile${notes ? `: ${notes}` : "."} Update your profile and resubmit.`,
    };
  }
  if (status === "rejected") {
    const why = String(user?.rejectionReason || "").trim();
    return {
      status,
      message: `Your ${label} profile verification was rejected${why ? `: ${why}` : "."} Update your details and resubmit for review.`,
    };
  }
  return {
    status,
    message: `Your ${label} profile is pending admin verification. Complete your profile and wait for approval to continue.`,
  };
}

/**
 * Evaluates worker profile completeness & required info before verification submission or admin approval.
 */
export function evaluateWorkerProfile(worker, documents = []) {
  const docs = Array.isArray(documents) ? documents : [];
  const phone = worker?.phone || worker?.contact || "";
  const hasAddress =
    hasText(worker?.address, 5) &&
    hasText(worker?.city, 2) &&
    hasText(worker?.state, 2) &&
    isValidPincode(worker?.pincode);
  const hasExperience =
    (worker?.experienceYears !== undefined &&
      worker?.experienceYears !== null &&
      worker?.experienceYears !== "" &&
      Number.isFinite(Number(worker.experienceYears)) &&
      Number(worker.experienceYears) >= 0) ||
    hasText(worker?.experienceDetails, 3);
  const hasGender = worker?.gender === "male" || worker?.gender === "female";

  const checks = [
    { key: "name", label: "Full name", required: true, done: hasText(worker?.name, 2) },
    { key: "phone", label: "Valid mobile number", required: true, done: isValidPhone(phone) },
    {
      key: "address",
      label: "Complete residential address (street, city, state, PIN code)",
      required: true,
      done: hasAddress,
    },
    {
      key: "personalDetails",
      label: "Personal details (gender)",
      required: true,
      done: hasGender,
    },
    {
      key: "professionalDetails",
      label: "Professional details (skills & work experience)",
      required: true,
      done: hasText(worker?.skills, 2) && hasExperience,
    },
    {
      key: "governmentId",
      label: "Valid government-issued ID number",
      required: true,
      done: hasGovernmentIdProfile(worker),
    },
    {
      key: "documents",
      label: "Government-issued ID proof document upload",
      required: true,
      done: hasGovernmentIdDocument(docs),
    },
    {
      key: "about",
      label: "Short bio / about me (optional)",
      required: false,
      done: hasText(worker?.about, 5),
    },
    {
      key: "preferred",
      label: "Preferred work areas",
      required: false,
      done: Array.isArray(worker?.serviceAreas) && worker.serviceAreas.length > 0,
    },
    {
      key: "availability",
      label: "Work availability schedule",
      required: false,
      done: Array.isArray(worker?.availability?.days) && worker.availability.days.length > 0,
    },
  ];
  const doneCount = checks.filter((c) => c.done).length;
  const missingRequired = checks.filter((c) => c.required && !c.done).map(({ key, label }) => ({ key, label }));
  const missingOptional = checks.filter((c) => !c.required && !c.done).map(({ key, label }) => ({ key, label }));
  return {
    percent: Math.round((doneCount / checks.length) * 100),
    readyForVerification: missingRequired.length === 0,
    missingRequired,
    missingOptional,
    checks,
  };
}

/**
 * Evaluates employer profile completeness & required info before verification submission or admin approval.
 */
export function evaluateEmployerProfile(employer, documents = []) {
  const docs = Array.isArray(documents) ? documents : [];
  const hasAddress =
    hasText(employer?.address, 5) &&
    hasText(employer?.city, 2) &&
    hasText(employer?.state, 2) &&
    isValidPincode(employer?.pincode);

  const checks = [
    { key: "contactName", label: "Contact person full name", required: true, done: hasText(employer?.contactName, 2) },
    { key: "phone", label: "Valid mobile number", required: true, done: isValidPhone(employer?.phone) },
    {
      key: "address",
      label: "Complete business address (street, city, state, PIN code)",
      required: true,
      done: hasAddress,
    },
    {
      key: "professionalDetails",
      label: "Business details (company name, industry & description)",
      required: true,
      done: hasText(employer?.companyName, 2) && hasText(employer?.industry, 2) && hasText(employer?.about, 10),
    },
    {
      key: "governmentId",
      label: "Valid government-issued ID number",
      required: true,
      done: hasGovernmentIdProfile(employer),
    },
    {
      key: "documents",
      label: "Government-issued ID proof document upload",
      required: true,
      done: hasGovernmentIdDocument(docs),
    },
    {
      key: "businessDocument",
      label: "Business registration / GST certificate (recommended)",
      required: false,
      done: docs.some((d) =>
        ["business_registration", "gst_certificate", "address_proof"].includes(String(d?.docType || "").toLowerCase()),
      ),
    },
    { key: "companySize", label: "Company size", required: false, done: hasText(employer?.companySize, 1) },
  ];
  const doneCount = checks.filter((c) => c.done).length;
  const missingRequired = checks.filter((c) => c.required && !c.done).map(({ key, label }) => ({ key, label }));
  const missingOptional = checks.filter((c) => !c.required && !c.done).map(({ key, label }) => ({ key, label }));
  return {
    percent: Math.round((doneCount / checks.length) * 100),
    readyForVerification: missingRequired.length === 0,
    missingRequired,
    missingOptional,
    checks,
  };
}

export function cleanVerificationReason(input, label = "Reason") {
  const cleaned = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  if (cleaned.length < REJECTION_REASON_MIN) {
    throw new HttpError(400, `${label} must be at least ${REJECTION_REASON_MIN} characters.`);
  }
  if (cleaned.length > REJECTION_REASON_MAX) {
    throw new HttpError(400, `${label} is too long (max ${REJECTION_REASON_MAX} characters).`);
  }
  return cleaned;
}

export function cleanMissingFieldsList(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(
    list
      .filter((x) => typeof x === "string")
      .map((x) => x.replace(/\s+/g, " ").trim().slice(0, 80))
      .filter(Boolean),
  )].slice(0, 15);
}

/** Strips admin identity fields when returning verification history to a worker or employer. */
export function sanitizeVerificationHistoryForUser(history = []) {
  return (Array.isArray(history) ? history : []).map((entry) => ({
    event: entry.event,
    status: entry.status,
    note: entry.note || "",
    missingFields: Array.isArray(entry.missingFields) ? entry.missingFields : [],
    actorType: entry.actorType === "admin" ? "admin" : entry.actorType || "system",
    at: entry.at,
  }));
}
