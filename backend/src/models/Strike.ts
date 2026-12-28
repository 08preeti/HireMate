import mongoose from "mongoose";

const strikeSchema = new mongoose.Schema(
  {
    accountType: { type: String, enum: ["worker", "employer"], required: true, index: true },
    accountId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    reportRef: { type: String, required: true, index: true },
    reportId: { type: mongoose.Schema.Types.ObjectId, ref: "Report" },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
    reason: { type: String, default: "", maxlength: 1000 },
    createdAt: { type: Date, default: Date.now, index: true },
    expiresAt: { type: Date, required: true, index: true },
    removedAt: Date,
    removedReason: { type: String, default: "" },
    removedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
  },
  { timestamps: false },
);

strikeSchema.index({ accountType: 1, accountId: 1, expiresAt: 1 });

export default (mongoose.models.Strike as mongoose.Model<any>) || mongoose.model("Strike", strikeSchema);
