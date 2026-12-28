import mongoose from "mongoose";

/**
 * Privacy-conscious JARVIS telemetry.
 *
 * Never add transcript, prompt, audio or free-text conversation fields here.
 * The admin portal only needs aggregate operational metadata.
 */
const jarvisEventSchema = new mongoose.Schema(
  {
    language: {
      type: String,
      enum: ["English", "Hindi", "Marathi", "Other"],
      required: true,
      index: true,
    },
    userType: { type: String, enum: ["worker", "employer"], required: true, index: true },
    inputMode: { type: String, enum: ["voice", "text"], required: true, index: true },
    intent: { type: String, required: true, index: true, maxlength: 80 },
    success: { type: Boolean, required: true, index: true },
    responseTimeMs: { type: Number, required: true, min: 0 },
    errorCode: { type: String, default: "", maxlength: 80 },
    occurredAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

jarvisEventSchema.index({ occurredAt: -1, _id: -1 });

export default (mongoose.models.JarvisEvent as mongoose.Model<any>) ||
  mongoose.model("JarvisEvent", jarvisEventSchema);
