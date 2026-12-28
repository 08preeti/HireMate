import mongoose from "mongoose";

export const DEFAULT_JOB_CATEGORIES = [
  { name: "Cook", slug: "cook", active: true },
  { name: "Driver", slug: "driver", active: true },
  { name: "Plumber", slug: "plumber", active: true },
  { name: "Electrician", slug: "electrician", active: true },
  { name: "Security Guard", slug: "security-guard", active: true },
  { name: "Housekeeping", slug: "housekeeping", active: true },
  { name: "Delivery", slug: "delivery", active: true },
  { name: "Construction", slug: "construction", active: true },
  { name: "Helper", slug: "helper", active: true },
  { name: "Other", slug: "other", active: true },
];

// A single platform settings document (key: "platform").
const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "platform" },
    platform: {
      name: { type: String, default: "HireMate" },
      supportEmail: { type: String, default: "" },
      timezone: { type: String, default: "Asia/Kolkata" },
      maintenanceMode: { type: Boolean, default: false },
      maintenanceMessage: { type: String, default: "" },
    },
    jobCategories: {
      type: [
        {
          _id: false,
          name: { type: String, required: true },
          slug: { type: String, required: true },
          type: { type: String, default: "", trim: true, maxlength: 60 },
          active: { type: Boolean, default: true },
        },
      ],
      default: DEFAULT_JOB_CATEGORIES,
    },
    languages: { type: [String], default: ["English", "Hindi", "Marathi"] },
    notifications: {
      emailEnabled: { type: Boolean, default: true },
      smsEnabled: { type: Boolean, default: false },
      announcementDigest: { type: Boolean, default: true },
      moderationAlerts: { type: Boolean, default: true },
    },
    moderation: {
      autoApproveJobs: { type: Boolean, default: true },
      requireReasonForSuspension: { type: Boolean, default: true },
      requireApprovalForNewEmployers: { type: Boolean, default: true },
      defaultReportPriority: {
        type: String,
        enum: ["low", "medium", "high", "critical"],
        default: "medium",
      },
      reportDeadlineHours: {
        critical: { type: Number, default: 24, min: 1, max: 720 },
        high: { type: Number, default: 48, min: 1, max: 720 },
        medium: { type: Number, default: 72, min: 1, max: 720 },
        low: { type: Number, default: 168, min: 1, max: 720 },
      },
      appealWindowDays: { type: Number, default: 14, min: 1, max: 90 },
      serialReporterMinReports: { type: Number, default: 5, min: 1, max: 100 },
      serialReporterDismissedPct: { type: Number, default: 70, min: 1, max: 100 },
    },
    jarvis: {
      enabled: { type: Boolean, default: true },
      voiceEnabled: { type: Boolean, default: true },
      languages: { type: [String], default: ["English", "Hindi", "Marathi"] },
      analyticsRetentionDays: { type: Number, default: 90, min: 30, max: 730 },
      // Deliberately fixed false: the portal never exposes conversation content.
      allowConversationReview: { type: Boolean, default: false },
    },
    security: {
      sessionHours: { type: Number, default: 168, min: 1, max: 336 },
      enforceMfaForAdmins: { type: Boolean, default: false },
      passwordMinLength: { type: Number, default: 12, min: 12, max: 72 },
      maxLoginAttemptsPer15Minutes: { type: Number, default: 5, min: 1, max: 20 },
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
  },
  { timestamps: true },
);

export default (mongoose.models.Setting as mongoose.Model<any>) || mongoose.model("Setting", settingSchema);
