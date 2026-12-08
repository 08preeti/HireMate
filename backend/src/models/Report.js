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
    reporterType: {
      type: String,
      enum: ["worker", "employer"],
      required: true,
    },
    // Part 3: the verified account behind the report. Optional so reports that
    // existed before Part 3 (no reporterId) stay valid.
    reporterId: { type: mongoose.Schema.Types.ObjectId, index: true },
    reporterName: { type: String, default: "" },
    reporterEmail: { type: String, default: "", lowercase: true, trim: true },
    reporterPhone: { type: String, default: "" },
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
    status: {
      type: String,
      enum: REPORT_STATUSES,
      default: "open",
      index: true,
    },
    priority: {
      type: String,
      enum: REPORT_PRIORITIES,
      default: "medium",
      index: true,
    },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    assignedToName: { type: String, default: "" },
    resolution: { type: String, default: "" },
    notes: { type: [reportNoteSchema], default: [] },
    timeline: { type: [reportTimelineSchema], default: [] },
    submittedAt: { type: Date, default: Date.now, index: true },
    resolvedAt: Date,
    // Duplicate guard: set only while the report is open / under review, so the
    // partial unique index below allows one live report per reporter + target.
    openKey: { type: String },
  },
  { timestamps: true },
);

const LIVE_STATUSES = ["open", "under_review"];

export const openReportKey = ({
  reporterType,
  reporterId,
  subjectType,
  subjectId,
}) =>
  reporterId && subjectId
    ? `${reporterType}:${reporterId}:${subjectType}:${subjectId}`
    : undefined;

// Runs for every save, including the admin status change, so closing a report
// (resolved / rejected) frees the slot without the admin service knowing.
reportSchema.pre("save", function syncOpenKey(next) {
  this.openKey = LIVE_STATUSES.includes(this.status)
    ? openReportKey(this)
    : undefined;
  next();
});

reportSchema.index(
  { openKey: 1 },
  { unique: true, partialFilterExpression: { openKey: { $type: "string" } } },
);

reportSchema.index({ submittedAt: -1, _id: -1 });

export default mongoose.models.Report || mongoose.model("Report", reportSchema);
