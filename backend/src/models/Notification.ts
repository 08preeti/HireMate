import mongoose from "mongoose";

export const NOTIFICATION_TYPES = [
  "job_match",
  "application_submitted",
  "application_accepted",
  "application_declined",
  "application_completed",
  "new_application",
  "worker_on_the_way",
  "worker_arrived",
  "worker_completed",
  "offer_confirmed",
  "offer_rejected",
  "application_withdrawn",
  "application_cancelled",
  "job_closed",
  "job_updated",
  "job_filled",
  "completion_requested",
  "completion_approved",
  "completion_rejected",
  "review_received",
  "announcement",
  "job_moderated",
  "job_unavailable",
  "appeal_approved",
  "appeal_denied",
  "report_under_review",
  "report_resolved",
  "report_dismissed",
  "report_received",
  "report_warning",
  "report_outcome",
  "report_escalated",
  "report_overdue",
  "report_reporter_details",
  "report_withdrawn",
  "report_rereview_requested",
  "report_subject_reply",
  "report_job_fixed",
  "account_three_strikes",
  "suspension_expired",
  "employer_approved",
  "employer_rejected",
  "verification_submitted",
  "verification_resubmitted",
  "verification_approved",
  "verification_rejected",
  "verification_more_info",
];

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, required: true },
    role: {
      type: String,
      enum: ["worker", "employer", "admin"],
      required: true,
    },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true },
    message: { type: String, default: "" },
    job: { type: mongoose.Schema.Types.ObjectId, ref: "Job" },
    application: { type: mongoose.Schema.Types.ObjectId, ref: "Application" },
    // Structured data for translated messages, e.g. { moderationStatus, reason } or { outcome }.
    meta: { type: mongoose.Schema.Types.Mixed },
    isRead: { type: Boolean, default: false },
    readAt: Date,

    dedupeKey: { type: String, required: true },
  },
  { timestamps: true },
);

notificationSchema.index({ recipient: 1, dedupeKey: 1 }, { unique: true });
notificationSchema.index({ recipient: 1, role: 1, isRead: 1, createdAt: -1 });

// The unfiltered notification list sorts by date, which the index above cannot do (isRead sits between).
notificationSchema.index({ recipient: 1, role: 1, createdAt: -1 });

const Notification = mongoose.model("Notification", notificationSchema);
Notification.on("index", (err) => {
  if (err) console.error("[notifications] index build failed:", err.message);
});

export default Notification;
