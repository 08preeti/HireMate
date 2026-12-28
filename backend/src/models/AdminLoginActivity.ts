import mongoose from "mongoose";

export const ADMIN_ACTIVITY = Object.freeze({
  LOGIN_SUCCESS: "login_success",
  LOGIN_FAILED: "login_failed",
  LOGIN_LOCKED: "login_locked",
  LOGIN_DISABLED: "login_disabled_account",
  MFA_FAILED: "mfa_failed",
  MFA_ENABLED: "mfa_enabled",
  RECOVERY_USED: "recovery_code_used",
  RECOVERY_REGENERATED: "recovery_codes_regenerated",
  REFRESH_REUSE: "refresh_token_reuse",
  LOGOUT: "logout",
  SESSION_REVOKED: "session_revoked",
  SESSIONS_REVOKED_ALL: "sessions_revoked_all",
  // Part 8: Super Admin password recovery (operator-issued, single-use token).
  RECOVERY_TOKEN_ISSUED: "password_recovery_issued",
  RECOVERY_TOKEN_CANCELLED: "password_recovery_cancelled",
  PASSWORD_RECOVERED: "password_recovered",
  RECOVERY_FAILED: "password_recovery_failed",
});

const adminLoginActivitySchema = new mongoose.Schema(
  {
    admin: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null, index: true },
    email: { type: String, maxlength: 254 }, // as typed (lower-cased) — for unknown-account attempts
    event: { type: String, enum: Object.values(ADMIN_ACTIVITY), required: true },
    reason: { type: String, maxlength: 200 },
    sessionId: { type: mongoose.Schema.Types.ObjectId, default: null },
    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

adminLoginActivitySchema.index({ admin: 1, createdAt: -1 });
adminLoginActivitySchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

export default (mongoose.models.AdminLoginActivity as mongoose.Model<any>) ||
  mongoose.model("AdminLoginActivity", adminLoginActivitySchema);
