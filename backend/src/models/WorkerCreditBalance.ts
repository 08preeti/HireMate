import mongoose from "mongoose";

const creditLotSchema = new mongoose.Schema(
  {
    lotId: { type: String, required: true },
    source: {
      type: String,
      enum: ["free", "purchase", "admin_bonus", "admin_add", "refund"],
      required: true,
    },
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WorkerCreditPlan",
      default: null,
    },
    planName: { type: String, default: "" },
    initialCredits: { type: Number, required: true, min: 0 },
    remainingCredits: { type: Number, required: true, min: 0 },
    grantedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: null },
    expiredProcessedAt: { type: Date, default: null },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      default: null,
    },
  },
  { _id: false },
);

const workerCreditBalanceSchema = new mongoose.Schema(
  {
    worker: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Worker",
      required: true,
      unique: true,
      index: true,
    },
    freeCreditsRemaining: { type: Number, default: 0, min: 0 },
    freeCreditsGranted: { type: Boolean, default: false, index: true },
    freeCreditsGrantedAt: { type: Date, default: null },
    purchasedCreditsRemaining: { type: Number, default: 0, min: 0 },
    totalCreditsConsumed: { type: Number, default: 0, min: 0 },
    totalCreditsExpired: { type: Number, default: 0, min: 0 },
    creditLots: { type: [creditLotSchema], default: [] },
    lastLowCreditAlertLevel: {
      type: String,
      enum: ["none", "low_3", "warning_1", "empty_0"],
      default: "none",
    },
  },
  { timestamps: true },
);

workerCreditBalanceSchema.index({ "creditLots.expiresAt": 1 });

const WorkerCreditBalance = (mongoose.models.WorkerCreditBalance ||
  mongoose.model("WorkerCreditBalance", workerCreditBalanceSchema)) as mongoose.Model<any>;

export default WorkerCreditBalance;
