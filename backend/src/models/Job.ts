import mongoose from "mongoose";
const multiLangField = {
  en: { type: String, default: "" },
  hi: { type: String, default: "" },
  mr: { type: String, default: "" },
};

const jobSchema = new mongoose.Schema(
  {
    jobTitle: multiLangField,

    description: multiLangField,

    skills: multiLangField,

    location: multiLangField,

    latitude: {
      type: Number,
    },

    longitude: {
      type: Number,
    },

    salary: {
      type: Number,
      required: true,
    },

    //
    paymentMethod: {
      type: String,
      default: "Cash",
    },

    isUrgent: {
      type: Boolean,
      default: false,
    },

    companyName: {
      type: String,
      default: "",
    },

    contactInfo: {
      type: String,
      default: "",
    },

    employer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employer",
      required: true,
    },

    category: { type: String, default: "" },

    jobType: {
      type: String,
      enum: ["one_day", "multi_day", "part_time", "full_time", "contract"],
    },

    experience: { type: String, default: "" },

    salaryUnit: { type: String, enum: ["hour", "day", "week", "month"] },

    paymentDetails: { type: String, default: "" },

    summary: { type: String },

    shift: { type: String, enum: ["day", "night", "half"] },

    workSchedule: { type: String, default: "" },

    startDate: { type: Date },

    duration: { type: String, default: "" },

    workInstructions: { type: String, default: "" },

    gateNote: { type: String, default: "" },

    perkItems: { type: [String], default: undefined },

    overtimeRate: { type: Number, default: 0 },

    addressLine: { type: String, default: "" },

    city: { type: String, default: "" },

    state: { type: String, default: "" },

    postalCode: { type: String, default: "" },

    photos: {
      type: [
        {
          contentType: { type: String, required: true },
          data: { type: Buffer, required: true },
          _id: false,
        },
      ],
      select: false,
      default: undefined,
    },

    photoCount: { type: Number, default: 0, min: 0, max: 4 },

    closedAt: { type: Date },

    completedAt: { type: Date },

    revision: { type: Number, default: 0, min: 0 },

    status: {
      type: String,
      enum: ["active", "closed", "filled", "completed"],
      default: "active",
    },

    // Admin moderation. Jobs created before the portal existed are approved so
    // they keep appearing exactly as they did before the integration.
    moderationStatus: {
      type: String,
      enum: ["pending", "approved", "rejected", "suspended"],
      default: "approved",
      index: true,
    },
    moderationReason: { type: String, default: "" },
    moderatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    moderatedAt: Date,

    vacancies: {
      type: Number,
      default: 1,
      min: 1,
    },

    filledPositions: {
      type: Number,
      default: 0,
      min: 0,
    },

    isFeatured: {
      type: Boolean,
      default: false,
      index: true,
    },

    featuredUntil: {
      type: Date,
      default: null,
      index: true,
    },

    featuredPurchaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeaturedJobPurchase",
      default: null,
    },
  },
  { timestamps: true },
);

// Hot read paths: an employer's own jobs, the public "active jobs" list, and the admin lists.
jobSchema.index({ employer: 1, createdAt: -1, _id: 1 });
jobSchema.index({ status: 1, isFeatured: -1, createdAt: -1, _id: 1 });
jobSchema.index({ status: 1, createdAt: -1, _id: 1 });
jobSchema.index({ createdAt: -1, _id: -1 });

const Job = (mongoose.models.Job ||
  mongoose.model("Job", jobSchema)) as mongoose.Model<any>;

export default Job;
