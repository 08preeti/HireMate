import mongoose from "mongoose";

const THIRTY_DAYS = 30 * 24 * 60 * 60;

// One document per signed-in browser. Only HASHES of the refresh token and the
// CSRF token are stored.
const adminSessionSchema = new mongoose.Schema(
  {
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
      index: true,
    },
    refreshTokenHash: { type: String, required: true },
    previousRefreshTokenHash: String, // for refresh-token reuse detection
    rotatedAt: Date,
    csrfHash: { type: String, required: true },
    tokenVersion: { type: Number, required: true },
    mfaVerified: { type: Boolean, default: false },

    userAgent: { type: String, maxlength: 300 },
    ip: { type: String, maxlength: 64 },
    lastUsedAt: { type: Date, default: Date.now },

    expiresAt: { type: Date, required: true }, // refresh-token expiry (sliding)
    absoluteExpiresAt: { type: Date, required: true }, // hard cap
    revokedAt: Date,
    revokedReason: String,
  },
  { timestamps: true },
);

// Keep expired/revoked sessions for 30 days as history, then let MongoDB delete them.
adminSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: THIRTY_DAYS });

export default (mongoose.models.AdminSession as mongoose.Model<any>) ||
  mongoose.model("AdminSession", adminSessionSchema);
