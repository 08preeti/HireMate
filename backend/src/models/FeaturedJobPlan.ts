import mongoose from "mongoose";

const featuredJobPlanSchema = new mongoose.Schema(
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
    durationDays: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
    isActive: { type: Boolean, default: true, index: true },
    isArchived: { type: Boolean, default: false, index: true },
    displayOrder: { type: Number, default: 0, index: true },
    isPopular: { type: Boolean, default: false },
  },
  { timestamps: true },
);

featuredJobPlanSchema.index({ isArchived: 1, isActive: 1, displayOrder: 1 });

const FeaturedJobPlan = (mongoose.models.FeaturedJobPlan ||
  mongoose.model("FeaturedJobPlan", featuredJobPlanSchema)) as mongoose.Model<any>;

export default FeaturedJobPlan;
