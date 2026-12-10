import mongoose from "mongoose";

const employerSchema = new mongoose.Schema(
  {
    companyName: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },

    // Optional profile fields used by the Admin portal. Existing employers simply
    // have blanks here; nothing is fabricated.
    contactName: { type: String, default: "" },
    phone: { type: String, default: "" },
    industry: { type: String, default: "" },
    city: { type: String, default: "" },
    state: { type: String, default: "" },
    website: { type: String, default: "" },
    companySize: { type: String, default: "" },
    about: { type: String, default: "" },
    // Profile photo: a small (client-resized) image stored as a data URL. "" = none.
    photo: { type: String, default: "" },
    verified: { type: Boolean, default: false },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },

    // Admin moderation (backward-compatible: every existing employer is active).
    // "pending" / "rejected" belong to the approval flow (moderation.requireApprovalForNewEmployers).
    // A missing status is treated as "active", so older employers need no migration.
    status: {
      type: String,
      enum: ["active", "pending", "rejected", "suspended"],
      default: "active",
      index: true,
    },
    approvedAt: Date,
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    rejectedAt: Date,
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    rejectionReason: { type: String, default: "" },
    suspensionReason: { type: String, default: "" },
    suspendedAt: Date,
    suspendedUntil: { type: Date, default: null },
    suspendedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
  },
  { timestamps: true },
);

export default mongoose.models.Employer || mongoose.model("Employer", employerSchema);