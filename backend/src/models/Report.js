import mongoose from "mongoose";

export const REPORT_STATUSES = ["open", "under_review", "resolved", "rejected"];
export const REPORT_PRIORITIES = ["low", "medium", "high", "critical"];
export const REPORT_CATEGORIES = [
  "payment",
  "safety",
  "harassment",
  "fraud",
  "no_show",
  "misconduct",
  "job_content",
  "other",
];

const reportNoteSchema = new mongoose.Schema(
  {
    note: { type: String, required: true, maxlength: 2000 },
    authorName: { type: String, required: true },
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const reportTimelineSchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    detail: { type: String, default: "" },
    actor: { type: String, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const reportSchema = new mongoose.Schema(
  {
    reference: { type: String, required: true, unique: true, index: true },
    category: { type: String, enum: REPORT_CATEGORIES, default: "other" },
    reporterType: { type: String, enum: ["worker", "employer"], required: true },
    reporterName: { type: String, default: "" },
    reporterEmail: { type: String, default: "", lowercase: true, trim: true },
    subjectType: {
      type: String,
      enum: ["worker", "employer", "job", "application"],
      required: true,
    },
    subjectId: { type: mongoose.Schema.Types.ObjectId },
    subjectLabel: { type: String, default: "" },
    description: { type: String, required: true, maxlength: 5000 },
    attachments: {
      type: [{ name: String, url: String }],
      default: [],
    },
    status: { type: String, enum: REPORT_STATUSES, default: "open", index: true },
    priority: { type: String, enum: REPORT_PRIORITIES, default: "medium", index: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    assignedToName: { type: String, default: "" },
    resolution: { type: String, default: "" },
    notes: { type: [reportNoteSchema], default: [] },
    timeline: { type: [reportTimelineSchema], default: [] },
    submittedAt: { type: Date, default: Date.now, index: true },
    resolvedAt: Date,
  },
  { timestamps: true },
);

reportSchema.index({ submittedAt: -1, _id: -1 });

export default mongoose.models.Report || mongoose.model("Report", reportSchema);
