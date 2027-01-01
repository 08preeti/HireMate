import mongoose from "mongoose";

const backgroundJobSchema = new mongoose.Schema(
  {
    type: { type: String, required: true, index: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ["pending", "processing", "completed", "failed"],
      default: "pending",
      index: true,
    },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    runAt: { type: Date, default: () => new Date(), index: true },
    lockedBy: { type: String, default: null },
    lockedUntil: { type: Date, default: null },
    lastError: { type: String, default: "" },
    dedupeKey: { type: String, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

backgroundJobSchema.index({ status: 1, runAt: 1 });
backgroundJobSchema.index(
  { type: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } },
);
backgroundJobSchema.index(
  { completedAt: 1 },
  { expireAfterSeconds: 7 * 24 * 3600, partialFilterExpression: { status: "completed" } },
);

export default mongoose.models.BackgroundJob ||
  mongoose.model("BackgroundJob", backgroundJobSchema);
