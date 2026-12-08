import mongoose from "mongoose";

// Immutable audit trail for Admin portal actions. Written best-effort by
// services/adminAuditService.js; never editable from the UI.
const auditLogSchema = new mongoose.Schema(
  {
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", index: true },
    actorName: { type: String, required: true, maxlength: 120 },
    actorEmail: { type: String, required: true, maxlength: 254 },
    action: { type: String, required: true, index: true, maxlength: 120 },
    module: { type: String, required: true, index: true, maxlength: 80 },
    targetType: { type: String, default: "", maxlength: 80 },
    targetId: { type: String, default: "", maxlength: 120 },
    targetLabel: { type: String, default: "", maxlength: 240 },
    details: { type: mongoose.Schema.Types.Mixed },
    ip: { type: String, default: "", maxlength: 64 },
    userAgent: { type: String, default: "", maxlength: 300 },
    occurredAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ occurredAt: -1, _id: -1 });

export default mongoose.models.AuditLog || mongoose.model("AuditLog", auditLogSchema);
