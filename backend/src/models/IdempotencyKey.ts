import mongoose from "mongoose";

const idempotencyKeySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, maxlength: 128 },
    scope: { type: String, required: true, maxlength: 200 },
    requestHash: { type: String, required: true },
    state: {
      type: String,
      enum: ["processing", "completed"],
      default: "processing",
      required: true,
    },
    responseStatus: { type: Number, default: 200 },
    responseBody: { type: mongoose.Schema.Types.Mixed },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

idempotencyKeySchema.index({ key: 1, scope: 1 }, { unique: true });
idempotencyKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.IdempotencyKey ||
  mongoose.model("IdempotencyKey", idempotencyKeySchema);
