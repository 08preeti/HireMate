import {
  registerEmployer,
  loginEmployer,
  requestPasswordReset,
  resetPassword,
} from "../services/employerAuthService.js";
import {
  deleteVerificationDoc,
  getUserVerification,
  streamVerificationDoc,
  submitVerification,
  uploadVerificationDoc,
} from "../services/verificationService.js";
import {
  validateEmployerRegister,
  validateEmployerLogin,
  validateForgotPassword,
  validateResetPassword,
} from "../validators/authValidators.js";
import { sendError } from "../utils/httpError.js";

export async function register(req, res) {
  try {
    validateEmployerRegister(req.body);
    const session = await registerEmployer(req.body);
    res.json({ success: true, message: "Registered successfully", ...session });
  } catch (err) {
    sendError(res, err, "Server error during registration", "error");
  }
}

export async function login(req, res) {
  try {
    validateEmployerLogin(req.body);
    res.json(await loginEmployer(req.body));
  } catch (err) {
    sendError(res, err, "Server error during login", "error");
  }
}

export async function forgotPassword(req, res) {
  try {
    validateForgotPassword(req.body);
    await requestPasswordReset(req.body.email);
    res.json({
      success: true,
      message: "If that email is registered, a reset link has been sent",
    });
  } catch (err) {
    sendError(res, err, "Could not send the reset link", "error");
  }
}

export async function setNewPassword(req, res) {
  try {
    validateResetPassword(req.body);
    await resetPassword(req.body.token, req.body.password);
    res.json({ success: true, message: "Password updated" });
  } catch (err) {
    sendError(res, err, "Could not reset the password", "error");
  }
}

export async function verificationStatus(req, res) {
  try {
    res.json(await getUserVerification("employer", req.auth.id));
  } catch (err) {
    sendError(res, err, "Failed to load verification status");
  }
}

export async function verificationUpload(req, res) {
  try {
    res
      .status(201)
      .json(
        await uploadVerificationDoc("employer", req.auth.id, req.body || {}),
      );
  } catch (err) {
    sendError(res, err, "Failed to upload document");
  }
}

export async function verificationDelete(req, res) {
  try {
    res.json(
      await deleteVerificationDoc("employer", req.auth.id, req.params.docId),
    );
  } catch (err) {
    sendError(res, err, "Failed to remove document");
  }
}

export async function verificationDocument(req, res) {
  try {
    const doc = await streamVerificationDoc(
      "employer",
      req.auth.id,
      req.params.docId,
    );
    res.set({
      "Content-Type": doc.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="${doc.filename}"`,
    });
    res.send(doc.data);
  } catch (err) {
    sendError(res, err, "Document not found");
  }
}

export async function verificationSubmit(req, res) {
  try {
    res.json(await submitVerification("employer", req.auth.id));
  } catch (err) {
    sendError(res, err, "Failed to submit verification");
  }
}
