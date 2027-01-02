import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    userType: {
      type: String,
      enum: ["worker", "employer"],
      required: true,
      index: true,
    },
    worker: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Worker",
      default: null,
      index: true,
    },
    employer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employer",
      default: null,
      index: true,
    },
    purpose: {
      type: String,
      enum: ["worker_credit_pack", "employer_subscription", "featured_job"],
      required: true,
      index: true,
    },
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    planModel: {
      type: String,
      enum: [
        "WorkerCreditPlan",
        "EmployerSubscriptionPlan",
        "FeaturedJobPlan",
      ],
      required: true,
    },
    planSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    targetJobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Job",
      default: null,
    },
    amount: { type: Number, required: true, min: 0 },
    amountPaise: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "INR" },
    creditsQuantity: { type: Number, default: null },
    razorpayOrderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    razorpayPaymentId: {
      type: String,
      trim: true,
    },
    razorpaySignature: { type: String, default: "" },
    status: {
      type: String,
      enum: [
        "created",
        "pending",
        "paid",
        "failed",
        "cancelled",
        "refunded",
        "partially_refunded",
      ],
      default: "created",
      index: true,
    },
    failureReason: { type: String, default: "" },
    paidAt: { type: Date, default: null },
    fulfilledAt: { type: Date, default: null },
    webhookVerified: { type: Boolean, default: false },
    refundedAmount: { type: Number, default: 0, min: 0 },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

paymentSchema.index(
  { razorpayPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { razorpayPaymentId: { $type: "string" } },
  },
);
paymentSchema.index({ createdAt: -1, _id: -1 });
paymentSchema.index({ userType: 1, status: 1, createdAt: -1 });

const Payment = (mongoose.models.Payment ||
  mongoose.model("Payment", paymentSchema)) as mongoose.Model<any>;

export default Payment;
