import {
  adminApplicationStatus,
  adminJobLifecycle,
  adminJobType,
  appliedAt,
  deriveWorkStatus,
  jobDescription,
  jobLocation,
  jobTitle,
  numberOr,
  salaryPeriod,
  splitSkills,
  workCancelledAt,
  workCompletedAt,
  workStartedAt,
} from "../utils/adminPortalUtils.js";
import { effectiveVerificationStatus } from "../utils/profileVerification.js";

export const idOf = (value) => (value ? String(value._id || value) : "");

export function workerSummary(worker) {
  if (!worker) return null;
  const verificationStatus = effectiveVerificationStatus(worker, "worker");
  return {
    id: idOf(worker),
    fullName: worker.name || "",
    email: worker.email || "",
    phone: worker.phone || "",
    city: worker.city || worker.location || "",
    state: worker.state || "",
    address: worker.address || worker.location || "",
    pincode: worker.pincode || "",
    governmentIdType: worker.governmentIdType || "",
    governmentIdMasked: worker.governmentIdMasked || "",
    skills: splitSkills(worker.skills),
    experienceYears: numberOr(worker.experienceYears),
    availability: worker.availability?.isAvailable === false ? "unavailable" : "available",
    bio: worker.about || "",
    status: worker.status || "active",
    verified: worker.verified === true || verificationStatus === "approved",
    verificationStatus,
    verificationSubmittedAt: worker.verificationSubmittedAt || worker.createdAt || null,
    verificationReviewedAt: worker.verificationReviewedAt || worker.approvedAt || worker.rejectedAt || null,
    rejectionReason: verificationStatus === "rejected" ? worker.rejectionReason || "" : "",
    rating: numberOr(worker.rating),
    reviewCount: numberOr(worker.totalReviews),
    completedJobs: numberOr(worker.completedJobs),
    registeredAt: worker.createdAt,
    suspensionReason: worker.suspensionReason || "",
    suspendedAt: worker.suspendedAt || null,
  };
}

export function employerSummary(employer) {
  if (!employer) return null;
  const verificationStatus = effectiveVerificationStatus(employer, "employer");
  return {
    id: idOf(employer),
    companyName: employer.companyName || "",
    contactName: employer.contactName || "",
    email: employer.email || "",
    phone: employer.phone || "",
    industry: employer.industry || "",
    city: employer.city || "",
    state: employer.state || "",
    address: employer.address || "",
    pincode: employer.pincode || "",
    governmentIdType: employer.governmentIdType || "",
    governmentIdMasked: employer.governmentIdMasked || "",
    website: employer.website || "",
    companySize: employer.companySize || "",
    about: employer.about || "",
    status: employer.status || "active",
    verified: employer.verified === true,
    verificationStatus,
    verificationSubmittedAt: employer.verificationSubmittedAt || employer.createdAt || null,
    verificationReviewedAt: employer.verificationReviewedAt || employer.approvedAt || employer.rejectedAt || null,
    rejectionReason: verificationStatus === "rejected" ? employer.rejectionReason || "" : "",
    rating: numberOr(employer.rating),
    reviewCount: numberOr(employer.reviewCount),
    registeredAt: employer.createdAt,
    suspensionReason: employer.suspensionReason || "",
    suspendedAt: employer.suspendedAt || null,
  };
}

export function employerRef(employer) {
  if (!employer) return null;
  return {
    id: idOf(employer),
    companyName: employer.companyName || "",
    city: employer.city || "",
    status: employer.status || "active",
    contactName: employer.contactName || "",
    email: employer.email || "",
    phone: employer.phone || "",
    industry: employer.industry || "",
    verified: employer.verified === true,
    rating: numberOr(employer.rating),
  };
}

export function workerRef(worker) {
  if (!worker) return null;
  return {
    id: idOf(worker),
    fullName: worker.name || "",
    city: worker.city || worker.location || "",
    skills: splitSkills(worker.skills),
    rating: numberOr(worker.rating),
    status: worker.status || "active",
    email: worker.email || "",
    phone: worker.phone || "",
    state: worker.state || "",
    experienceYears: numberOr(worker.experienceYears),
    reviewCount: numberOr(worker.totalReviews),
  };
}

export function jobRef(job) {
  if (!job) return null;
  return {
    id: idOf(job),
    title: jobTitle(job),
    category: job.category || "",
    location: jobLocation(job),
    salaryMin: numberOr(job.salary),
    salaryMax: numberOr(job.salary),
    salaryPeriod: salaryPeriod(job.salaryUnit),
    description: jobDescription(job),
    jobType: adminJobType(job.jobType),
    moderationStatus: job.moderationStatus || "approved",
    lifecycleStatus: adminJobLifecycle(job.status),
    vacancies: numberOr(job.vacancies, 1),
    postedAt: job.createdAt,
    expiresAt: null,
    employer: job.employer ? employerRef(job.employer) : null,
  };
}

export function jobSummary(job, { employer, applicationCount = 0 }: any = {}) {
  return {
    id: idOf(job),
    title: jobTitle(job),
    description: jobDescription(job),
    category: job.category || "",
    location: jobLocation(job),
    salaryMin: numberOr(job.salary),
    salaryMax: numberOr(job.salary),
    salaryPeriod: salaryPeriod(job.salaryUnit),
    jobType: adminJobType(job.jobType),
    skills: splitSkills(job.skills?.en || job.skills),
    vacancies: numberOr(job.vacancies, 1),
    lifecycleStatus: adminJobLifecycle(job.status),
    moderationStatus: job.moderationStatus || "approved",
    moderationReason: job.moderationReason || "",
    moderatedAt: job.moderatedAt || null,
    moderatedBy: job.moderatedBy
      ? { name: job.moderatedBy.name || "", email: job.moderatedBy.email || "" }
      : undefined,
    postedAt: job.createdAt,
    expiresAt: null,
    applicationCount,
    employer: employer ? employerRef(employer) : job.employer ? employerRef(job.employer) : null,
  };
}

export function applicationTimeline(application) {
  const entries = Array.isArray(application?.timeline) ? application.timeline : [];
  return entries.map((entry) => ({
    label: String(entry.event || "").replace(/_/g, " "),
    detail: entry.note || "",
    at: entry.at || application?.createdAt,
    actor: entry.by || "system",
  }));
}

export function applicationSummary(application, { worker, employer, job }: any = {}) {
  return {
    id: idOf(application),
    status: adminApplicationStatus(application.status),
    originalStatus: application.status,
    workStatus: deriveWorkStatus(application),
    appliedAt: appliedAt(application),
    workStartedAt: workStartedAt(application),
    workCompletedAt: workCompletedAt(application),
    workCancelledAt: workCancelledAt(application),
    worker: workerRef(worker),
    employer: employerRef(employer),
    job: jobRef(job),
    timeline: applicationTimeline(application),
    coverNote: application.message || application.coverNote || "",
    workNotes: application.workNotes || "",
    workerRating: application.rating ?? null,
    workerReview: application.review || "",
    employerRating: application.employerRating ?? null,
    employerReview: application.employerReview || "",
  };
}

export function workRecord(application, { worker, employer, job }: any = {}) {
  return {
    id: idOf(application),
    workStatus: deriveWorkStatus(application),
    workStartedAt: workStartedAt(application),
    workCompletedAt: workCompletedAt(application),
    workCancelledAt: workCancelledAt(application),
    appliedAt: appliedAt(application),
    worker: worker ? workerRef(worker) : null,
    employer: employer ? employerRef(employer) : null,
    job: job ? jobRef(job) : null,
    timeline: applicationTimeline(application),
    workNotes: application.workNotes || "",
    workerRating: application.rating ?? null,
    workerReview: application.review || "",
    readOnly: true,
  };
}

export function auditLogDto(log) {
  return {
    id: idOf(log),
    adminId: log.adminId ? String(log.adminId) : undefined,
    actorName: log.actorName,
    actorEmail: log.actorEmail,
    action: log.action,
    module: log.module,
    targetType: log.targetType || "",
    targetId: log.targetId || "",
    targetLabel: log.targetLabel || "",
    type: log.type || "action",
    details: log.details,
    before: log.before,
    after: log.after,
    ip: log.ip || "",
    userAgent: log.userAgent || "",
    occurredAt: log.occurredAt || log.createdAt,
  };
}

export function adminDto(admin, { permissions, activeSessions = 0 }: any = {}) {
  const isSuper = admin.accountType === "super_admin";
  return {
    id: idOf(admin),
    name: admin.name || "",
    email: admin.email || "",
    role: admin.accountType,
    accountType: admin.accountType,
    permissions: permissions || (isSuper ? ["*"] : admin.permissions || []),
    status: admin.status === "disabled" ? "deactivated" : "active",
    rawStatus: admin.status,
    mfaEnabled: admin.mfa?.enabled === true,
    lastLoginAt: admin.lastLoginAt || null,
    createdAt: admin.createdAt,
    updatedAt: admin.updatedAt,
    activeSessions,
  };
}
