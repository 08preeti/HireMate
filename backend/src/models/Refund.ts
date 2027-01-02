import mongoose from "mongoose";

const refundSchema = new mongoose.Schema(
  {
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      required: true,
      index: true,
    },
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
    },
    employer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employer",
      default: null,
    },
    purpose: {
      type: String,
      enum: ["worker_credit_pack", "employer_subscription", "featured_job"],
      required: true,
    },
    amount: { type: Number, required: true, min: 1 },
    amountPaise: { type: Number, required: true, min: 100 },
    razorpayPaymentId: { type: String, required: true },
    razorpayRefundId: { type: String, trim: true },
    status: {
      type: String,
      enum: ["pending", "processed", "failed"],
      default: "pending",
      index: true,
    },
    reason: { type: String, required: true, maxlength: 500 },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },
    adminName: { type: String, default: "" },
    adminEmail: { type: String, default: "" },
    policyImpact: { type: String, default: "" },
    processedAt: { type: Date, default: null },
    failureReason: { type: String, default: "" },
  },
  { timestamps: true },
);

refundSchema.index(
  { razorpayRefundId: 1 },
  {
    unique: true,
    partialFilterExpression: { razorpayRefundId: { $type: "string" } },
  },
);
refundSchema.index({ createdAt: -1, _id: -1 });

const Refund = (mongoose.models.Refund ||
  mongoose.model("Refund", refundSchema)) as mongoose.Model<any>;

export default Refund;
