import mongoose from "mongoose";

const employerSubscriptionSchema = new mongoose.Schema(
  {
    employer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employer",
      required: true,
      index: true,
    },
    plan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "EmployerSubscriptionPlan",
      required: true,
    },
    planSnapshot: {
      _id: false,
      slug: { type: String, required: true },
      name: { type: String, required: true },
      monthlyPrice: { type: Number, required: true },
      activeJobLimit: { type: Number, required: true },
      applicationLimitPerJob: { type: Number, default: null },
      features: { type: [String], default: [] },
      durationDays: { type: Number, default: null },
      isDefaultFree: { type: Boolean, default: false },
    },
    status: {
      type: String,
      enum: ["active", "expired", "suspended", "cancelled", "downgraded"],
      default: "active",
      index: true,
    },
    startDate: { type: Date, required: true, default: Date.now },
    expiryDate: { type: Date, default: null, index: true },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      default: null,
    },
    renewedFrom: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "EmployerSubscription",
      default: null,
    },
    suspendedReason: { type: String, default: "" },
    suspendedAt: { type: Date, default: null },
    adminNote: { type: String, default: "" },
    downgradedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

employerSubscriptionSchema.index({ employer: 1, status: 1, createdAt: -1 });
employerSubscriptionSchema.index(
  { payment: 1 },
  { unique: true, partialFilterExpression: { payment: { $type: "objectId" } } },
);

const EmployerSubscription = (mongoose.models.EmployerSubscription ||
  mongoose.model(
    "EmployerSubscription",
    employerSubscriptionSchema,
  )) as mongoose.Model<any>;

export default EmployerSubscription;
