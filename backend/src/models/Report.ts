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

// Visible to the REPORTED party (never the reporter's identity): admin warnings, actions, disclosure, ask_side and outcome.
export const SUBJECT_NOTICE_KINDS = ["warning", "suspended", "job_suspended", "disclosure", "ask_side", "outcome"];
const subjectNoticeSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: SUBJECT_NOTICE_KINDS, required: true },
    message: { type: String, required: true, maxlength: 1000 },
    at: { type: Date, default: Date.now },
    // Admin-internal reference to who took the action (never sent to reporter/subject DTOs).
    actionAdminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "Job" },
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
export const APPEAL_KINDS = ["account_suspension", "warning", "job_suspension"];

const appealSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: APPEAL_KINDS, default: "account_suspension" },
    accountType: { type: String, enum: ["worker", "employer"], required: true },
    accountId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    sourceReportId: { type: mongoose.Schema.Types.ObjectId, ref: "Report" },
    sourceReportRef: { type: String, default: "" },
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "Job" },
    actionAdminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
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
      type: [
        {
          _id: false,
          id: String,
          name: String,
          url: String,
          contentType: String,
          sizeBytes: Number,
          uploadedAt: Date,
        },
      ],
      default: [],
    },
    evidenceFiles: {
      type: [
        {
          _id: false,
          id: { type: String, required: true },
          name: { type: String, required: true },
          contentType: { type: String, required: true },
          data: { type: Buffer, required: true },
          sizeBytes: { type: Number, required: true },
          uploadedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
      select: false,
    },
    status: { type: String, enum: REPORT_STATUSES, default: "open", index: true },
    priority: { type: String, enum: REPORT_PRIORITIES, default: "medium", index: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    assignedToName: { type: String, default: "" },
    resolution: { type: String, default: "" },
    // Stage 1: safe, user-facing outcome messages written on close (never internal notes).
    reporterOutcomeMessage: { type: String, default: "", maxlength: 1000 },
    subjectOutcomeMessage: { type: String, default: "", maxlength: 1000 },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    // Stage 1: escalation to admins who can suspend accounts or jobs.
    escalatedAt: Date,
    escalatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    escalatedByName: { type: String, default: "" },
    escalationReason: { type: String, default: "", maxlength: 1000 },
    // Stage 1: set atomically by the overdue-alerts scheduler so each report notifies admins once.
    overdueAlertedAt: Date,
    // Stage 2: reporter withdrawal, re-review, reported-person reply and job-fixed notice.
    outcome: { type: String, default: "" },
    withdrawnAt: Date,
    reReviewRequestedAt: Date,
    reReviewReason: { type: String, default: "", maxlength: 1000 },
    reReviewExcludedAdminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    subjectReply: {
      text: { type: String, default: "", maxlength: 1000 },
      createdAt: Date,
      updatedAt: Date,
      editCount: { type: Number, default: 0 },
    },
    subjectJobFixedAt: Date,
    subjectJobFixedNote: { type: String, default: "", maxlength: 1000 },
    // Stage 5: admin-only anti-abuse flags (never exposed to reporter or reported views).
    flags: {
      type: [
        {
          _id: false,
          type: { type: String, enum: ["serial_reporter", "possible_retaliation"], required: true },
          at: { type: Date, default: Date.now },
          detail: { type: String, default: "", maxlength: 500 },
        },
      ],
      default: [],
    },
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

export default (mongoose.models.Report as mongoose.Model<any>) || mongoose.model("Report", reportSchema);
