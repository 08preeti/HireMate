import mongoose from "mongoose";
import {
  ADMIN_ACCOUNT_TYPES,
  ADMIN_STATUS,
  ALL_ADMIN_PERMISSIONS,
} from "../constants/adminRoles.js";

// Separate collection from Worker / Employer. Never reused for their sessions.
const adminSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true, select: false },

    // Immutable: an account can never be promoted to / demoted from Super Admin.
    accountType: {
      type: String,
      enum: Object.values(ADMIN_ACCOUNT_TYPES),
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: Object.values(ADMIN_STATUS),
      default: ADMIN_STATUS.ACTIVE,
    },
    // Super Admin holds every permission implicitly; this is for Staff Admins.
    permissions: {
      type: [{ type: String, enum: ALL_ADMIN_PERMISSIONS }],
      default: [],
    },

    mfa: {
      enabled: { type: Boolean, default: false },
      // AES-256-GCM encrypted TOTP secrets (never stored in plain text).
      secretEnc: { type: String, select: false },
      pendingSecretEnc: { type: String, select: false },
      // Last accepted 30s TOTP step — blocks replay of a code.
      lastUsedStep: { type: Number, default: 0 },
      enabledAt: Date,
    },
    recoveryCodes: {
      type: [{ hash: { type: String, required: true }, usedAt: Date }],
      default: [],
      select: false,
    },

    // Bumped to invalidate every outstanding token for this admin at once.
    tokenVersion: { type: Number, default: 0 },

    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: Date,

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
    lastLoginAt: Date,
    lastLoginIp: String,
  },
  { timestamps: true },
);

adminSchema.index({ email: 1 }, { unique: true, name: "admin_email_unique" });

// DATABASE-LEVEL guarantee of exactly one Super Admin: only super_admin documents
// are indexed, and the index is unique, so a second insert always fails (E11000)
// even if two processes race.
adminSchema.index(
  { accountType: 1 },
  {
    unique: true,
    partialFilterExpression: { accountType: ADMIN_ACCOUNT_TYPES.SUPER_ADMIN },
    name: "one_super_admin_only",
  },
);

export default (mongoose.models.Admin as mongoose.Model<any>) || mongoose.model("Admin", adminSchema);
