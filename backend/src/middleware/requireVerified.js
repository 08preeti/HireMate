import mongoose from "mongoose";
import VerificationDocument from "../models/VerificationDocument.js";
import { ACCOUNT_NOT_VERIFIED_CODE, verificationActionBlock } from "../utils/profileVerification.js";

async function buildVerificationBlockPayload(req, block) {
  let hasDocuments = false;
  if (mongoose.connection.readyState === 1 && mongoose.connection.db && req.auth?.id) {
    hasDocuments = Boolean(
      await VerificationDocument.exists({
        ownerType: req.auth.role,
        ownerId: req.auth.id,
      }),
    );
  }
  const submitted = Boolean(req.user?.verificationSubmittedAt) || hasDocuments;
  return {
    message: block.message,
    code: ACCOUNT_NOT_VERIFIED_CODE,
    role: req.auth.role,
    verificationStatus: block.status,
    submitted,
    hasDocuments,
    rejectionReason: block.status === "rejected" ? req.user?.rejectionReason || "" : "",
    notes: req.user?.verificationNotes || "",
    missingFields: Array.isArray(req.user?.verificationMissingFields) ? req.user.verificationMissingFields : [],
  };
}

/**
 * Enforces profile verification on protected Worker / Employer activity routes.
 * Suspended accounts are already blocked by `authenticate` before reaching here.
 */
export async function requireVerifiedAccount(req, res, next) {
  if (!req.auth || !req.user) {
    return res.status(401).json({ message: "Authentication required" });
  }
  const block = verificationActionBlock(req.user, req.auth.role);
  if (block) {
    return res.status(403).json(await buildVerificationBlockPayload(req, block));
  }
  return next();
}

/**
 * Enforces profile verification when the request is authenticated (e.g. via optionalAuthenticate),
 * while allowing unauthenticated public visitors on public catalog endpoints.
 */
export async function requireVerifiedIfAuthenticated(req, res, next) {
  if (!req.auth || !req.user) return next();
  const block = verificationActionBlock(req.user, req.auth.role);
  if (block) {
    return res.status(403).json(await buildVerificationBlockPayload(req, block));
  }
  return next();
}
