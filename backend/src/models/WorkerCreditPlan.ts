import mongoose from "mongoose";

const workerCreditPlanSchema = new mongoose.Schema(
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
    price: { type: Number, required: true, min: 0 },
    credits: { type: Number, required: true, min: 1 },
    // null or 0 = lifetime (never expires)
    validityDays: { type: Number, default: null, min: 0 },
    isDefaultFree: { type: Boolean, default: false, index: true },
    isActive: { type: Boolean, default: true, index: true },
    isArchived: { type: Boolean, default: false, index: true },
    displayOrder: { type: Number, default: 0, index: true },
    isPopular: { type: Boolean, default: false },
  },
  { timestamps: true },
);

workerCreditPlanSchema.index({ isArchived: 1, isActive: 1, displayOrder: 1 });

const WorkerCreditPlan = (mongoose.models.WorkerCreditPlan ||
  mongoose.model("WorkerCreditPlan", workerCreditPlanSchema)) as mongoose.Model<any>;

export default WorkerCreditPlan;
