import mongoose from "mongoose";

const employerSubscriptionPlanSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 60,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: "", trim: true, maxlength: 500 },
    monthlyPrice: { type: Number, required: true, min: 0 },
    activeJobLimit: { type: Number, required: true, min: 1 },
    // null means no numeric cap enforced (e.g., Enterprise, or Business if admin leaves unlimited)
    applicationLimitPerJob: { type: Number, default: null, min: 1 },
    features: { type: [String], default: [] },
    // null or 0 = ongoing (Free plan); 30 = monthly paid plan
    durationDays: { type: Number, default: 30, min: 0 },
    isDefaultFree: { type: Boolean, default: false, index: true },
    isActive: { type: Boolean, default: true, index: true },
    isArchived: { type: Boolean, default: false, index: true },
    displayOrder: { type: Number, default: 0, index: true },
    isPopular: { type: Boolean, default: false },
  },
  { timestamps: true },
);

employerSubscriptionPlanSchema.index({ isArchived: 1, isActive: 1, displayOrder: 1 });

const EmployerSubscriptionPlan = (mongoose.models.EmployerSubscriptionPlan ||
  mongoose.model(
    "EmployerSubscriptionPlan",
    employerSubscriptionPlanSchema,
  )) as mongoose.Model<any>;

export default EmployerSubscriptionPlan;
