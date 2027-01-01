import mongoose from "mongoose";

const employerSchema = new mongoose.Schema(
  {
    companyName: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    // Forgot password: only a SHA-256 hash of the emailed token is stored.
    passwordResetHash: {
      type: String,
      select: false,
      index: true,
      sparse: true,
    },
    passwordResetExpires: { type: Date, select: false },
    // Sign-in tokens issued before this moment are rejected.
    passwordChangedAt: Date,

    // Optional profile fields used by the Admin portal. Existing employers simply
    // have blanks here; nothing is fabricated.
    contactName: { type: String, default: "" },
    phone: { type: String, default: "" },
    industry: { type: String, default: "" },
    address: { type: String, default: "" },
    city: { type: String, default: "" },
    state: { type: String, default: "" },
    pincode: { type: String, default: "" },
    website: { type: String, default: "" },
    companySize: { type: String, default: "" },
    about: { type: String, default: "" },
    // Profile photo: a small (client-resized) image stored as a data URL. "" = none.
    photo: { type: String, default: "" },
    governmentIdType: {
      type: String,
      enum: ["aadhaar", "pan", "driving_license", "voter_id", "passport", ""],
      default: "",
    },
    governmentIdNumber: { type: String, default: "", select: false },
    governmentIdMasked: { type: String, default: "" },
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
    verificationStatus: {
      type: String,
      enum: ["pending", "more_info_requested", "approved", "rejected"],
      index: true,
    },
    verificationSubmittedAt: Date,
    verificationReviewedAt: Date,
    verificationReviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
    },
    verificationNotes: { type: String, default: "" },
    verificationMissingFields: { type: [String], default: [] },
    verificationHistory: {
      type: [
        {
          _id: false,
          event: {
            type: String,
            enum: [
              "registered",
              "submitted",
              "resubmitted",
              "approved",
              "rejected",
              "more_info_requested",
              "reverification_requested",
              "document_uploaded",
              "document_removed",
            ],
            required: true,
          },
          status: { type: String, default: "" },
          note: { type: String, default: "" },
          missingFields: { type: [String], default: [] },
          actorType: {
            type: String,
            enum: ["worker", "employer", "admin", "system"],
            default: "system",
          },
          actorId: mongoose.Schema.Types.ObjectId,
          actorName: { type: String, default: "" },
          at: { type: Date, default: Date.now },
        },
      ],
      default: undefined,
    },
    suspensionReason: { type: String, default: "" },
    suspendedAt: Date,
    suspendedUntil: { type: Date, default: null },
    suspendedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
  },
  { timestamps: true },
);

employerSchema.index({ createdAt: -1, _id: -1 });

export default (mongoose.models.Employer as mongoose.Model<any>) ||
  mongoose.model("Employer", employerSchema);
