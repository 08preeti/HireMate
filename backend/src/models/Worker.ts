import mongoose from "mongoose";

const workerSchema = new mongoose.Schema(
  {
    name: String,
    phone: String,
    email: { type: String, default: "", trim: true, lowercase: true },
    skills: mongoose.Schema.Types.Mixed,
    location: String,
    address: { type: String, default: "" },
    city: { type: String, default: "" },
    state: { type: String, default: "" },
    pincode: { type: String, default: "" },
    gender: { type: String, enum: ["male", "female", ""], default: "" },
    governmentIdType: {
      type: String,
      enum: ["aadhaar", "pan", "driving_license", "voter_id", "passport", ""],
      default: "",
    },
    governmentIdNumber: { type: String, default: "", select: false },
    governmentIdMasked: { type: String, default: "" },

    // Admin moderation (backward-compatible: every existing worker is active).
    status: {
      type: String,
      enum: ["active", "suspended"],
      default: "active",
      index: true,
    },
    verified: { type: Boolean, default: false },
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
    approvedAt: Date,
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    rejectedAt: Date,
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    rejectionReason: { type: String, default: "" },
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
    completedJobs: { type: Number, default: 0, min: 0 },

    rating: { type: Number, default: 0 },
    totalReviews: { type: Number, default: 0 },
    currentLocation: { lat: Number, lng: Number },
    about: { type: String, default: "" },
    notificationPrefs: {
      jobMatches: { type: Boolean, default: true },
    },
    experienceYears: { type: Number, min: 0, max: 60 },
    experienceDetails: { type: String, default: "" },
    serviceAreas: { type: [String], default: [] },
    availability: {
      isAvailable: { type: Boolean, default: true },
      days: { type: [String], default: [] },
      from: { type: String, default: "" },
      to: { type: String, default: "" },
    },

    otp: String,
    otpExpires: Date,
    otpAttempts: { type: Number, default: 0 },
  },
  { timestamps: true },
);

workerSchema.index(
  { phone: 1 },
  { unique: true, partialFilterExpression: { phone: { $type: "string" } } },
);

workerSchema.index({ createdAt: -1, _id: -1 });

const Worker = mongoose.model("Worker", workerSchema);

Worker.on("index", (err) => {
  if (err)
    console.error(
      "[workers] unique phone index failed (duplicate phone numbers already exist?):",
      err.message,
    );
});

export default Worker;
