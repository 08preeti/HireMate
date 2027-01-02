import mongoose from "mongoose";

const creditTransactionSchema = new mongoose.Schema(
  {
    worker: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Worker",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        "free_grant",
        "purchase",
        "application_deduction",
        "application_refund",
        "expiration",
        "admin_add",
        "admin_deduct",
        "admin_bonus",
        "admin_refund",
        "payment_refund",
      ],
      required: true,
      index: true,
    },
    // Positive for additions, negative for deductions/expirations/reversals
    amount: { type: Number, required: true },
    bucket: {
      type: String,
      enum: ["free", "purchased", "mixed"],
      required: true,
    },
    balanceAfterFree: { type: Number, required: true, min: 0 },
    balanceAfterPurchased: { type: Number, required: true, min: 0 },
    balanceAfterTotal: { type: Number, required: true, min: 0 },
    job: { type: mongoose.Schema.Types.ObjectId, ref: "Job", default: null },
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Application",
      default: null,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      default: null,
      index: true,
    },
    plan: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WorkerCreditPlan",
      default: null,
    },
    planSnapshot: {
      _id: false,
      name: String,
      price: Number,
      credits: Number,
      validityDays: Number,
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
    note: { type: String, default: "", maxlength: 500 },
    expiresAt: { type: Date, default: null },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

creditTransactionSchema.index({ worker: 1, createdAt: -1, _id: -1 });
creditTransactionSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const CreditTransaction = (mongoose.models.CreditTransaction ||
  mongoose.model("CreditTransaction", creditTransactionSchema)) as mongoose.Model<any>;

export default CreditTransaction;
