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
    verified: { type: Boolean, default: false },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },

    // Admin moderation (backward-compatible: every existing employer is active).
    status: { type: String, enum: ["active", "suspended"], default: "active", index: true },
    suspensionReason: { type: String, default: "" },
    suspendedAt: Date,
    suspendedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
  },
  { timestamps: true },
);

export default mongoose.models.Employer || mongoose.model("Employer", employerSchema);
