import mongoose from "mongoose";
import Worker from "../models/Worker.js";
import Employer from "../models/Employer.js";
import VerificationDocument from "../models/VerificationDocument.js";
import { HttpError } from "../utils/httpError.js";
import { cleanText } from "../utils/adminPortalUtils.js";
import { cleanRejectionReason } from "../utils/employerApproval.js";
import {
  cleanMissingFieldsList,
  cleanVerificationReason,
  effectiveVerificationStatus,
  EMPLOYER_DOC_TYPES,
  evaluateEmployerProfile,
  evaluateWorkerProfile,
  sanitizeVerificationHistoryForUser,
  WORKER_DOC_TYPES,
} from "../utils/profileVerification.js";
import {
  safeEvidenceFilename,
  sniffImageType,
  stripImageMetadata,
} from "./reportEvidence.js";
import { auditFromRequest } from "./adminAuditService.js";
import { notifyUserVerification, notifyVerificationAdmins } from "./notificationService.js";

export const MAX_VERIFICATION_DOCS = 8;
export const MAX_VERIFICATION_DOC_BYTES = 5 * 1024 * 1024;

const DATA_URL =
  /^data:(image\/(?:jpeg|jpg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/i;

function sniffDocumentType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 5) return null;
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  return sniffImageType(buf);
}

const modelForRole = (role) => (role === "employer" ? Employer : Worker);
const moduleForRole = (role) => (role === "employer" ? "employers" : "workers");
const labelForUser = (role, user) =>
  role === "employer"
    ? user?.companyName || user?.email || "Employer"
    : user?.name || user?.phone || "Worker";

export function parseVerificationDocInput(role, body: any = {}) {
  const allowedTypes = role === "employer" ? EMPLOYER_DOC_TYPES : WORKER_DOC_TYPES;
  const docType = typeof body.docType === "string" ? body.docType.trim().toLowerCase() : "other";
  if (!allowedTypes.includes(docType)) {
    throw new HttpError(400, "Choose a valid document type.");
  }
  const title = cleanText(body.title || docType.replace(/_/g, " "), 120) || "Verification document";
  const rawUrl = body.fileDataUrl || body.dataUrl || body.url || "";
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new HttpError(400, "Choose a JPG, PNG, WebP image or PDF document to upload.");
  }
  const m = DATA_URL.exec(rawUrl.trim());
  if (!m) {
    throw new HttpError(400, "Documents must be JPG, PNG, WebP images or PDF files.");
  }
  const rawBuf = Buffer.from(m[2], "base64");
  if (!rawBuf.length) {
    throw new HttpError(400, "The uploaded file is empty.");
  }
  if (rawBuf.length > MAX_VERIFICATION_DOC_BYTES) {
    throw new HttpError(400, "Document file must be 5 MB or smaller.");
  }
  const realType = sniffDocumentType(rawBuf);
  if (!realType) {
    throw new HttpError(400, "Invalid or corrupted file. Upload a real JPG, PNG, WebP image or PDF.");
  }
  const data = realType === "application/pdf" ? rawBuf : stripImageMetadata(rawBuf, realType);
  const ext = realType === "application/pdf" ? "pdf" : null;
  const safeName = ext
    ? `${cleanText(body.filename || title, 40).replace(/[^a-zA-Z0-9_-]+/g, "-") || "document"}.pdf`
    : safeEvidenceFilename(body.filename || title, realType);
  return {
    docType,
    title,
    filename: safeName,
    contentType: realType,
    sizeBytes: data.length,
    data,
  };
}

export function docMetaDto(doc, ownerType, ownerId, { forAdmin = false } = {}) {
  const id = String(doc._id);
  const url = forAdmin
    ? `/api/admin/portal/${ownerType}s/${encodeURIComponent(String(ownerId))}/documents/${encodeURIComponent(id)}`
    : `/api/${ownerType === "worker" ? "workers" : "employer"}/verification/documents/${encodeURIComponent(id)}`;
  return {
    id,
    docType: doc.docType,
    title: doc.title,
    filename: doc.filename,
    contentType: doc.contentType,
    sizeBytes: doc.sizeBytes,
    status: doc.status || "submitted",
    reviewNote: doc.reviewNote || "",
    uploadedAt: doc.uploadedAt || doc.createdAt,
    url,
  };
}

export async function listVerificationDocuments(role, ownerId, { forAdmin = false } = {}) {
  if (!mongoose.isValidObjectId(ownerId)) return [];
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return [];
  const docs = await (VerificationDocument as any).find({ ownerType: role, ownerId })
    .select("-data")
    .sort({ uploadedAt: -1, createdAt: -1 })
    .lean();
  return docs.map((d) => docMetaDto(d, role, ownerId, { forAdmin }));
}

export async function buildVerificationSummary(role, user, docs, { forAdmin = false } = {}) {
  const completeness =
    role === "employer"
      ? evaluateEmployerProfile(user, docs)
      : evaluateWorkerProfile(user, docs);
  const status = effectiveVerificationStatus(user, role);
  const history = Array.isArray(user?.verificationHistory) ? user.verificationHistory : [];
  const docList = Array.isArray(docs) ? docs : [];
  return {
    status,
    verified: user?.verified === true || status === "approved",
    submitted: Boolean(user?.verificationSubmittedAt),
    hasDocuments: docList.length > 0,
    submittedAt: user?.verificationSubmittedAt || null,
    reviewedAt: user?.verificationReviewedAt || user?.approvedAt || user?.rejectedAt || null,
    rejectionReason: status === "rejected" ? user?.rejectionReason || "" : "",
    notes: user?.verificationNotes || "",
    missingFields: Array.isArray(user?.verificationMissingFields) ? user.verificationMissingFields : [],
    governmentIdType: user?.governmentIdType || "",
    governmentIdMasked: user?.governmentIdMasked || "",
    completeness,
    documents: docList,
    history: forAdmin ? history : sanitizeVerificationHistoryForUser(history),
  };
}

export async function getUserVerification(role, userId) {
  if (!mongoose.isValidObjectId(userId)) throw new HttpError(404, "Account not found");
  const Model: any = modelForRole(role);
  const user = await Model.findById(userId).lean();
  if (!user) throw new HttpError(404, "Account not found");
  const docs = await listVerificationDocuments(role, userId, { forAdmin: false });
  return buildVerificationSummary(role, user, docs, { forAdmin: false });
}

export async function uploadVerificationDoc(role, userId, body) {
  if (!mongoose.isValidObjectId(userId)) throw new HttpError(404, "Account not found");
  const Model: any = modelForRole(role);
  const user = await Model.findById(userId);
  if (!user) throw new HttpError(404, "Account not found");

  const existingCount = await VerificationDocument.countDocuments({ ownerType: role, ownerId: userId });
  if (existingCount >= MAX_VERIFICATION_DOCS) {
    throw new HttpError(400, `You can upload up to ${MAX_VERIFICATION_DOCS} verification documents.`);
  }

  const parsed = parseVerificationDocInput(role, body);
  const doc = await (VerificationDocument as any).create({
    ownerType: role,
    ownerId: userId,
    ...parsed,
    status: "submitted",
    uploadedAt: new Date(),
  });

  await Model.updateOne(
    { _id: userId },
    {
      $push: {
        verificationHistory: {
          event: "document_uploaded",
          status: effectiveVerificationStatus(user, role),
          note: `Uploaded ${parsed.title}`,
          actorType: role,
          actorId: user._id,
          at: new Date(),
        },
      },
    },
  );

  return docMetaDto(doc, role, userId, { forAdmin: false });
}

export async function deleteVerificationDoc(role, userId, docId) {
  if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(docId)) {
    throw new HttpError(404, "Document not found");
  }
  const deleted = await (VerificationDocument as any).findOneAndDelete({
    _id: docId,
    ownerType: role,
    ownerId: userId,
  });
  if (!deleted) throw new HttpError(404, "Document not found");

  const Model: any = modelForRole(role);
  const user = await Model.findById(userId).select("status verified verificationStatus").lean();
  await Model.updateOne(
    { _id: userId },
    {
      $push: {
        verificationHistory: {
          event: "document_removed",
          status: effectiveVerificationStatus(user, role),
          note: `Removed ${deleted.title}`,
          actorType: role,
          actorId: userId,
          at: new Date(),
        },
      },
    },
  );
  return { deleted: true, id: String(docId) };
}

export async function streamVerificationDoc(role, ownerId, docId) {
  if (!mongoose.isValidObjectId(ownerId) || !mongoose.isValidObjectId(docId)) {
    throw new HttpError(404, "Document not found");
  }
  const doc = await (VerificationDocument as any).findOne({
    _id: docId,
    ownerType: role,
    ownerId,
  }).select("+data contentType filename title");
  if (!doc || !doc.data) throw new HttpError(404, "Document not found");
  const data = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from(doc.data.buffer || doc.data);
  return {
    contentType: doc.contentType,
    filename: doc.filename || "document",
    data,
  };
}

export async function submitVerification(role, userId) {
  if (!mongoose.isValidObjectId(userId)) throw new HttpError(404, "Account not found");
  const Model: any = modelForRole(role);
  const user = await Model.findById(userId);
  if (!user) throw new HttpError(404, "Account not found");
  if (user.status === "suspended") {
    throw new HttpError(403, "Suspended accounts cannot submit verification.");
  }

  const docs = await listVerificationDocuments(role, userId, { forAdmin: false });
  const evaluation =
    role === "employer"
      ? evaluateEmployerProfile(user, docs)
      : evaluateWorkerProfile(user, docs);

  if (!evaluation.readyForVerification) {
    const missingNames = evaluation.missingRequired.map((m) => m.label);
    throw new HttpError(
      400,
      `Complete all required profile details and upload at least one verification document before submitting: ${missingNames.join(", ")}.`,
      { missingRequired: evaluation.missingRequired },
    );
  }

  const previousStatus = effectiveVerificationStatus(user, role);
  const history = Array.isArray(user.verificationHistory) ? user.verificationHistory : [];
  const hasSubmittedBefore = history.some(
    (entry) => entry.event === "submitted" || entry.event === "resubmitted",
  );
  const isResubmit =
    previousStatus === "rejected" ||
    previousStatus === "more_info_requested" ||
    hasSubmittedBefore;

  const now = new Date();
  const event = isResubmit ? "resubmitted" : "submitted";
  if (role === "employer") user.status = "pending";
  user.verified = false;
  user.verificationStatus = "pending";
  user.verificationSubmittedAt = now;
  user.rejectionReason = "";
  user.verificationNotes = "";
  user.verificationMissingFields = [];
  user.verificationHistory = [
    ...(Array.isArray(user.verificationHistory) ? user.verificationHistory : []),
    {
      event,
      status: "pending",
      note: isResubmit ? "Updated profile details and resubmitted for verification" : "Profile submitted for verification review",
      actorType: role,
      actorId: user._id,
      at: now,
    },
  ];
  await user.save();

  const noteType = isResubmit ? "verification_resubmitted" : "verification_submitted";
  await notifyUserVerification(({
    role,
    recipient: user._id,
    type: noteType,
    title: isResubmit ? "Verification resubmitted" : "Verification submitted",
    message: isResubmit
      ? "Your updated profile and documents have been resubmitted for review."
      : "Your profile and documents have been submitted for verification review.",
    meta: { role, verificationStatus: "pending" },
  } as any));

  const label = labelForUser(role, user);
  await notifyVerificationAdmins({
    type: noteType,
    title: isResubmit ? `${role === "employer" ? "Employer" : "Worker"} verification resubmitted` : `New ${role} verification submitted`,
    message: `${label} ${isResubmit ? "resubmitted" : "submitted"} their profile for verification review.`,
    meta: { targetType: role, targetId: String(user._id), verificationStatus: "pending" },
    dedupeKey: `${noteType}:admin:${role}:${user._id}:${now.getTime()}`,
  });

  return buildVerificationSummary(role, user, docs, { forAdmin: false });
}

export async function adminApproveProfile(req, role) {
  const Model: any = modelForRole(role);
  const user = await Model.findById(req.params.id);
  if (!user) throw new HttpError(404, `${role === "employer" ? "Employer" : "Worker"} not found`);
  if (user.status === "suspended") {
    throw new HttpError(409, `Reactivate this suspended ${role} before approving it.`);
  }

  const currentVerStatus = effectiveVerificationStatus(user, role);
  const needsActivation = role === "employer" && (user.status === "pending" || user.status === "rejected");
  if (user.verified === true && currentVerStatus === "approved" && !needsActivation) {
    throw new HttpError(409, `This ${role} is already approved.`);
  }

  const docs = await listVerificationDocuments(role, user._id, { forAdmin: true });
  const completeness =
    role === "employer"
      ? evaluateEmployerProfile(user, docs)
      : evaluateWorkerProfile(user, docs);
  if (!completeness.readyForVerification) {
    const missingNames = completeness.missingRequired.map((m) => m.label);
    throw new HttpError(
      400,
      `Cannot approve ${role} until all required profile details, address, government ID proof, and documents are submitted. Missing: ${missingNames.join(", ")}.`,
      { missingRequired: completeness.missingRequired },
    );
  }

  const reason = cleanText(req.body?.reason, 500);
  const previousStatus = role === "employer" ? user.status || "active" : currentVerStatus;
  const now = new Date();

  user.verified = true;
  if (role === "employer") user.status = "active";
  user.verificationStatus = "approved";
  user.verificationReviewedAt = now;
  user.verificationReviewedBy = req.admin?._id;
  user.approvedAt = now;
  user.approvedBy = req.admin?._id;
  user.rejectedAt = undefined;
  user.rejectedBy = undefined;
  user.rejectionReason = "";
  user.verificationNotes = reason || "";
  user.verificationMissingFields = [];
  user.verificationHistory = [
    ...(Array.isArray(user.verificationHistory) ? user.verificationHistory : []),
    {
      event: "approved",
      status: "approved",
      note: reason || "Profile verified and approved",
      actorType: "admin",
      actorId: req.admin?._id,
      actorName: req.admin?.name || "Admin",
      at: now,
    },
  ];
  await user.save();

  await VerificationDocument.updateMany(
    { ownerType: role, ownerId: user._id },
    { $set: { status: "approved", reviewNote: "", reviewedAt: now, reviewedBy: req.admin?._id } },
  );

  await auditFromRequest(req, {
    action: `${role}.approved`,
    module: moduleForRole(role),
    targetType: role,
    targetId: user._id,
    targetLabel: labelForUser(role, user),
    details: { reason, previousStatus },
  });

  // Do NOT include admin identity in user-facing notification.
  await notifyUserVerification({
    role,
    recipient: user._id,
    type: role === "employer" ? "employer_approved" : "verification_approved",
    title: "Profile verified and approved",
    message:
      role === "employer"
        ? "Your employer account has been verified and approved. You can now post jobs and hire workers."
        : "Your worker profile has been verified and approved. You can now apply for jobs.",
    meta: { verificationStatus: "approved", ...(reason ? { reason } : {}) },
    dedupeKey: `${role}_approved:${user._id}:${now.getTime()}`,
  });

  return role === "employer"
    ? { status: user.status, verified: true }
    : { status: user.status, verificationStatus: user.verificationStatus, verified: true };
}

export async function adminRejectProfile(req, role) {
  const Model: any = modelForRole(role);
  const user = await Model.findById(req.params.id);
  if (!user) throw new HttpError(404, `${role === "employer" ? "Employer" : "Worker"} not found`);
  if (user.status === "suspended") {
    throw new HttpError(409, `This ${role} account is suspended.`);
  }

  const currentVerStatus = effectiveVerificationStatus(user, role);
  if (role === "employer" && user.status !== "pending") {
    throw new HttpError(409, "Only an employer that is waiting for approval can be rejected.");
  }
  if (role === "worker" && !["pending", "more_info_requested"].includes(currentVerStatus)) {
    throw new HttpError(409, "Only a worker profile waiting for verification can be rejected.");
  }

  const reason = cleanRejectionReason(req.body?.reason);
  const now = new Date();

  user.verified = false;
  if (role === "employer") user.status = "rejected";
  user.verificationStatus = "rejected";
  user.rejectionReason = reason;
  user.rejectedAt = now;
  user.rejectedBy = req.admin?._id;
  user.verificationReviewedAt = now;
  user.verificationReviewedBy = req.admin?._id;
  user.verificationNotes = "";
  user.verificationHistory = [
    ...(Array.isArray(user.verificationHistory) ? user.verificationHistory : []),
    {
      event: "rejected",
      status: "rejected",
      note: reason,
      actorType: "admin",
      actorId: req.admin?._id,
      actorName: req.admin?.name || "Admin",
      at: now,
    },
  ];
  await user.save();

  await auditFromRequest(req, {
    action: `${role}.rejected`,
    module: moduleForRole(role),
    targetType: role,
    targetId: user._id,
    targetLabel: labelForUser(role, user),
    details: { reason },
  });

  await notifyUserVerification({
    role,
    recipient: user._id,
    type: role === "employer" ? "employer_rejected" : "verification_rejected",
    title: "Profile verification not approved",
    message: `Your ${role} verification was rejected: ${reason}. Please update your details and resubmit for review.`,
    meta: { reason, verificationStatus: "rejected" },
    dedupeKey: `${role}_rejected:${user._id}:${now.getTime()}`,
  });

  return { status: user.status, verificationStatus: user.verificationStatus, verified: false };
}

export async function adminRequestMoreInfo(req, role) {
  const Model: any = modelForRole(role);
  const user = await Model.findById(req.params.id);
  if (!user) throw new HttpError(404, `${role === "employer" ? "Employer" : "Worker"} not found`);
  if (user.status === "suspended") {
    throw new HttpError(409, `Reactivate this suspended ${role} first.`);
  }

  const message = cleanVerificationReason(req.body?.message ?? req.body?.reason, "Message to user");
  const missingFields = cleanMissingFieldsList(req.body?.missingFields);
  const reuploadDocIds = Array.isArray(req.body?.reuploadDocIds)
    ? req.body.reuploadDocIds.filter((id) => mongoose.isValidObjectId(id))
    : [];

  const currentVerStatus = effectiveVerificationStatus(user, role);
  const isReverification = currentVerStatus === "approved" || user.verified === true;
  const event = isReverification ? "reverification_requested" : "more_info_requested";
  const now = new Date();
  user.verified = false;
  if (role === "employer") user.status = "pending";
  user.verificationStatus = "more_info_requested";
  user.verificationNotes = message;
  user.verificationMissingFields = missingFields;
  user.verificationReviewedAt = now;
  user.verificationReviewedBy = req.admin?._id;
  user.rejectionReason = "";
  user.verificationHistory = [
    ...(Array.isArray(user.verificationHistory) ? user.verificationHistory : []),
    {
      event,
      status: "more_info_requested",
      note: message,
      missingFields,
      actorType: "admin",
      actorId: req.admin?._id,
      actorName: req.admin?.name || "Admin",
      at: now,
    },
  ];
  await user.save();

  if (reuploadDocIds.length) {
    await VerificationDocument.updateMany(
      { _id: { $in: reuploadDocIds }, ownerType: role, ownerId: user._id },
      { $set: { status: "reupload_requested", reviewNote: message, reviewedAt: now, reviewedBy: req.admin?._id } },
    );
  }

  await auditFromRequest(req, {
    action: isReverification ? `${role}.reverification_requested` : `${role}.verification_info_requested`,
    module: moduleForRole(role),
    targetType: role,
    targetId: user._id,
    targetLabel: labelForUser(role, user),
    details: { message, missingFields, reuploadDocIds, isReverification },
  });

  await notifyUserVerification({
    role,
    recipient: user._id,
    type: "verification_more_info",
    title: isReverification ? "Profile re-verification required" : "Additional verification details needed",
    message: isReverification
      ? `Admin requested re-verification of your profile: ${message}${missingFields.length ? ` Flagged: ${missingFields.join(", ")}.` : ""} Update your details or documents and resubmit for review.`
      : `${message}${missingFields.length ? ` Missing: ${missingFields.join(", ")}.` : ""}`,
    meta: { reason: message, missingFields, verificationStatus: "more_info_requested" },
    dedupeKey: `${role}_more_info:${user._id}:${now.getTime()}`,
  });

  return {
    status: user.status,
    verificationStatus: user.verificationStatus,
    verified: false,
    reverificationRequested: isReverification,
    notes: user.verificationNotes,
    missingFields: user.verificationMissingFields,
  };
}
