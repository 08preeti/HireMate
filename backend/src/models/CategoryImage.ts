import mongoose from "mongoose";

const categoryImageSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    contentType: {
      type: String,
      required: true,
      enum: ["image/jpeg", "image/png", "image/webp"],
    },
    data: {
      type: Buffer,
      required: true,
      select: false,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    originalName: {
      type: String,
      default: "",
    },
    version: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
    },
  },
  { timestamps: true },
);

export default (mongoose.models.CategoryImage as mongoose.Model<any>) ||
  mongoose.model("CategoryImage", categoryImageSchema);
