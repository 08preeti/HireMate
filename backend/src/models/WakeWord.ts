import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    phrase: { type: String, required: true, trim: true, unique: true, maxlength: 40 },
    sensitivity: { type: Number, default: 0.5, min: 0, max: 1 },
    active: { type: Boolean, default: true },
    model: { type: Buffer, required: true, select: false },
    // Documents without this (old engine) are never offered to users.
    engine: { type: String },
  },
  { timestamps: true },
);

export default mongoose.model("WakeWord", schema);