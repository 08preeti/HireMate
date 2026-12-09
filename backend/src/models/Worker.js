import mongoose from "mongoose";

const workerSchema = new mongoose.Schema(
  {
    name: String,
    phone: String,
    email: { type: String, default: "", trim: true, lowercase: true },
    skills: String,
    location: String,
    city: { type: String, default: "" },
    state: { type: String, default: "" },
    gender: { type: String, enum: ["male", "female", ""], default: "" },

    // Admin moderation (backward-compatible: every existing worker is active).
    status: { type: String, enum: ["active", "suspended"], default: "active", index: true },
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

const Worker = mongoose.model("Worker", workerSchema);

Worker.on("index", (err) => {
  if (err)
    console.error(
      "[workers] unique phone index failed (duplicate phone numbers already exist?):",
      err.message,
    );
});

export default Worker;
