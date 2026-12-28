import mongoose from "mongoose";

// One-time Super Admin password-recovery token. It is created only by the operator-run script
// (`npm run admin:recover`) and only its SHA-256 hash is stored, so a database leak cannot be
// replayed. At most one token exists per admin; it expires quickly, locks after a few wrong
// guesses and is deleted the moment it is used.
const adminRecoveryTokenSchema = new mongoose.Schema(
  {
    admin: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", required: true, unique: true },
    tokenHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    issuedFromHost: { type: String, maxlength: 120 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// MongoDB removes expired tokens by itself (the service also checks expiry, the TTL monitor is slow).
adminRecoveryTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default (mongoose.models.AdminRecoveryToken as mongoose.Model<any>) ||
  mongoose.model("AdminRecoveryToken", adminRecoveryTokenSchema);
