import mongoose from "mongoose";

const featuredJobPurchaseSchema = new mongoose.Schema(
  {
    employer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employer",
      required: true,
      index: true,
    },
    job: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Job",
      required: true,
      index: true,
    },
    plan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "FeaturedJobPlan",
      required: true,
    },
    planSnapshot: {
      _id: false,
      slug: String,
      name: String,
      durationDays: Number,
      price: Number,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      required: true,
      unique: true,
    },
    status: {
      type: String,
      enum: ["active", "expired", "refunded", "cancelled"],
      default: "active",
      index: true,
    },
    startsAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true },
);

featuredJobPurchaseSchema.index({ employer: 1, createdAt: -1 });
featuredJobPurchaseSchema.index({ status: 1, expiresAt: 1 });

const FeaturedJobPurchase = (mongoose.models.FeaturedJobPurchase ||
  mongoose.model(
    "FeaturedJobPurchase",
    featuredJobPurchaseSchema,
  )) as mongoose.Model<any>;

export default FeaturedJobPurchase;
