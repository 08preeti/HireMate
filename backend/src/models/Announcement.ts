import mongoose from "mongoose";

export const ANNOUNCEMENT_STATUSES = ["draft", "scheduled", "published", "archived"];
export const ANNOUNCEMENT_AUDIENCES = ["workers", "employers", "all"];
export const ANNOUNCEMENT_PRIORITIES = ["normal", "important", "urgent"];

const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, required: true, trim: true, maxlength: 5000 },
    audience: {
      type: String,
      enum: ANNOUNCEMENT_AUDIENCES,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ANNOUNCEMENT_STATUSES,
      default: "draft",
      index: true,
    },
    priority: {
      type: String,
      enum: ANNOUNCEMENT_PRIORITIES,
      default: "normal",
    },
    scheduledAt: Date,
    publishedAt: Date,
    archivedAt: Date,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    createdByName: { type: String, default: "" },
    createdByEmail: { type: String, default: "" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    // Set while one instance is auto-publishing this scheduled announcement, so a
    // second instance cannot claim it. A stale claim (crashed instance) is retaken.
    publishClaim: {
      by: { type: String, default: "" },
      at: { type: Date, default: null },
    },
    delivery: {
      status: {
        type: String,
        enum: ["simulated", "queued", "sent", "failed", "not_sent"],
        default: "not_sent",
      },
      attemptedAt: Date,
      message: { type: String, default: "" },
    },
  },
  { timestamps: true },
);

announcementSchema.index({ createdAt: -1, _id: -1 });
announcementSchema.index({ status: 1, scheduledAt: 1 });

export default (mongoose.models.Announcement as mongoose.Model<any>) ||
  mongoose.model("Announcement", announcementSchema);
