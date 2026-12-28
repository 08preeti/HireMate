import mongoose from "mongoose";

const verificationDocumentSchema = new mongoose.Schema(
  {
    ownerType: {
      type: String,
      enum: ["worker", "employer"],
      required: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    docType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    filename: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    contentType: {
      type: String,
      required: true,
      enum: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    data: {
      type: Buffer,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: ["submitted", "approved", "reupload_requested"],
      default: "submitted",
    },
    reviewNote: {
      type: String,
      default: "",
      maxlength: 500,
    },
    reviewedAt: Date,
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true },
);

verificationDocumentSchema.index({ ownerType: 1, ownerId: 1, uploadedAt: -1 });

export default (mongoose.models.VerificationDocument as mongoose.Model<any>) ||
  mongoose.model("VerificationDocument", verificationDocumentSchema);
