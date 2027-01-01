import mongoose from "mongoose";

export const TIMELINE_EVENTS = [
  "submitted",
  "reviewed",
  "accepted",
  "declined",
  "confirmed",
  "rejected",
  "withdrawn",
  "cancelled",
  "on_the_way",
  "arrived",
  "completion_requested",
  "completion_rejected",
  "completed",
];

const applicationSchema = new mongoose.Schema(
  {
    job: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Job",
      required: true,
    },

    employer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employer",
      required: true,
    },

    worker: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Worker",
    },

    applicantName: String,
    applicantContact: String,
    message: String,

    rating: Number,
    review: String,
    ratedAt: Date,

    employerRating: Number,
    employerReview: String,
    employerRatedAt: Date,

    completionRequestedAt: Date,
    completionRejection: {
      _id: false,
      reason: String,
      at: Date,
    },
    completedAt: Date,
    cancellationReason: String,

    status: {
      type: String,
      enum: [
        "pending",
        "declined",
        "accepted",
        "confirmed",
        "rejected",
        "on_the_way",
        "arrived",
        "completed",
        "withdrawn",
        "cancelled",
      ],
      default: "pending",
    },

    isCompleted: {
      type: Boolean,
      default: false,
    },

    // Admin-portal work lifecycle. All fields are optional and derived from the
    // existing status/timeline when absent, so old applications keep working.
    workStatus: {
      type: String,
      enum: ["not_started", "active", "completed", "cancelled"],
      default: "not_started",
    },
    appliedAt: { type: Date },
    workStartedAt: Date,
    workCompletedAt: Date,
    workCancelledAt: Date,
    coverNote: { type: String, default: "" },
    workNotes: { type: String, default: "" },

    timeline: [
      {
        _id: false,
        event: { type: String, enum: TIMELINE_EVENTS, required: true },
        at: { type: Date, default: Date.now },
        by: {
          type: String,
          enum: ["worker", "employer", "admin"],
          required: true,
        },
        note: String,
      },
    ],

    locationConsent: {
      type: Boolean,
      default: false,
    },

    locationConsentAt: Date,

    liveLocation: {
      _id: false,
      lat: Number,
      lng: Number,
      accuracy: Number,
      recordedAt: Date,
      updatedAt: Date,

      start: { _id: false, lat: Number, lng: Number },
    },
  },
  { timestamps: true },
);

applicationSchema.pre("validate", function () {
  if (this.isNew && !this.timeline.length)
    this.timeline.push({ event: "submitted", by: "worker", at: new Date() });
});

applicationSchema.index(
  { job: 1, worker: 1 },
  { unique: true, partialFilterExpression: { worker: { $exists: true } } },
);

applicationSchema.index({ "liveLocation.updatedAt": 1 }, { sparse: true });

// Hot read paths (the unique { job, worker } index above already serves lookups by job).
applicationSchema.index({ employer: 1, createdAt: -1, _id: 1 });
applicationSchema.index({ job: 1, status: 1 });
applicationSchema.index({ employer: 1, status: 1 });
applicationSchema.index({ worker: 1, status: 1 });
applicationSchema.index({ applicantContact: 1 });
applicationSchema.index({ applicantName: 1 });
applicationSchema.index({ status: 1, updatedAt: -1 });
applicationSchema.index({ createdAt: -1, _id: -1 });

const Application = (mongoose.models.Application ||
  mongoose.model("Application", applicationSchema)) as mongoose.Model<any>;
Application.on("index", (err) => {
  if (err)
    console.error(
      "[applications] index build failed (duplicate applications already exist?):",
      err.message,
    );
});

export default Application;
