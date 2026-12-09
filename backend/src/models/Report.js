import mongoose from "mongoose";
import { REPORTABLE_CATEGORIES, REPORT_DESCRIPTION_MAX } from "../utils/reportRules.js";

export const REPORT_STATUSES = ["open", "under_review", "resolved", "rejected"];
export const REPORT_PRIORITIES = ["low", "medium", "high", "critical"];
// Part 8: a suspended user's appeal is stored as a Report of type "appeal" so admins handle it
// in the same Reports queue. Documents created before Part 8 have no `type` and are reports.
export const REPORT_TYPES = ["report", "appeal"];
export const APPEAL_DECISIONS = ["approved", "denied"];
// Everything a person can file under, plus "appeal", which only the appeal flow sets.
// Lifecycle (see lifecycleStage in utils/reportRules.js):
//   Submitted (open) -> Under review -> Action taken (resolved) or Dismissed (rejected)
//   -> Appeal window (closedAt .. appealDeadline) -> Closed.
export const REPORT_CATEGORIES = [...REPORTABLE_CATEGORIES, "appeal"];

const OPEN_STATUSES = ["open", "under_review"];

/** One open report per reporter + target: this key is unique while the report is open. */
export const openReportKey = ({ reporterType, reporterId, subjectType, subjectId }) =>
  [reporterType, reporterId, subjectType, subjectId].map(String).join(":");

// Visible to the REPORTED party (never the reporter's identity): admin warnings, actions and outcome.
export const SUBJECT_NOTICE_KINDS = ["warning", "suspended", "job_suspended", "outcome"];
const subjectNoticeSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: SUBJECT_NOTICE_KINDS, required: true },
    message: { type: String, required: true, maxlength: 1000 },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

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

// Only set on appeals. `decisionNote` is the message the user is shown, so admins must write it
// for the user; internal discussion goes in the report's private notes instead.
const appealSchema = new mongoose.Schema(
  {
    accountType: { type: String, enum: ["worker", "employer"], required: true },
    accountId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    suspendedAt: Date,
    decision: { type: String, enum: APPEAL_DECISIONS },
    decidedAt: Date,
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    decisionNote: { type: String, default: "", maxlength: 1000 },
  },
  { _id: false },
);

const reportSchema = new mongoose.Schema(
  {
    type: { type: String, enum: REPORT_TYPES, default: "report", index: true },
    reference: { type: String, required: true, unique: true, index: true },
    category: { type: String, enum: REPORT_CATEGORIES, default: "other" },
    reporterType: { type: String, enum: ["worker", "employer"], required: true },
    reporterId: { type: mongoose.Schema.Types.ObjectId, index: true },
    reporterName: { type: String, default: "" },
    reporterPhone: { type: String, default: "" },
    reporterEmail: { type: String, default: "", lowercase: true, trim: true },
    subjectType: {
      type: String,
      enum: ["worker", "employer", "job", "application"],
      required: true,
    },
    subjectId: { type: mongoose.Schema.Types.ObjectId },
    subjectLabel: { type: String, default: "" },
    // The ACCOUNT affected by the report: the worker / employer themselves, or the owner of a reported job.
    targetAccountType: { type: String, enum: ["worker", "employer"] },
    targetAccountId: { type: mongoose.Schema.Types.ObjectId, index: true },
    subjectNotices: { type: [subjectNoticeSchema], default: [] },
    description: { type: String, required: true, maxlength: REPORT_DESCRIPTION_MAX },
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
    appeal: { type: appealSchema, default: undefined },
    // When an admin must have reviewed it by (set from the priority when the report is filed).
    dueAt: { type: Date, index: true },
    // Set when the report is decided (resolved or rejected). The appeal window runs until appealDeadline.
    closedAt: Date,
    appealDeadline: Date,
    openKey: { type: String },
    submittedAt: { type: Date, default: Date.now, index: true },
    resolvedAt: Date,
  },
  { timestamps: true },
);

reportSchema.index({ submittedAt: -1, _id: -1 });
// Blocks a second open report from the same reporter on the same target (409), even under races.
reportSchema.index(
  { openKey: 1 },
  { unique: true, partialFilterExpression: { openKey: { $type: "string" } } },
);

// Keep openKey in step with status, so closing a report frees the slot with no extra code elsewhere.
reportSchema.pre("save", function setOpenKey(next) {
  const trackable =
    this.type !== "appeal" && this.reporterId && this.subjectId && OPEN_STATUSES.includes(this.status);
  this.openKey = trackable
    ? openReportKey({
        reporterType: this.reporterType,
        reporterId: this.reporterId,
        subjectType: this.subjectType,
        subjectId: this.subjectId,
      })
    : undefined;
  next();
});

export default mongoose.models.Report || mongoose.model("Report", reportSchema);
