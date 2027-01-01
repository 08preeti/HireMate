import mongoose from "mongoose";
import { AUDIT_TYPE_LIST, AUDIT_TYPES } from "../constants/auditEvents.js";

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
    // "action" (default, also for rows written before this field existed), "view" or "export".
    type: { type: String, enum: AUDIT_TYPE_LIST, default: AUDIT_TYPES.ACTION },
    details: { type: mongoose.Schema.Types.Mixed },
    // Changed fields only, secrets redacted (see utils/auditSanitizer.js).
    before: { type: mongoose.Schema.Types.Mixed },
    after: { type: mongoose.Schema.Types.Mixed },
    ip: { type: String, default: "", maxlength: 64 },
    userAgent: { type: String, default: "", maxlength: 300 },
    occurredAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ occurredAt: -1, _id: -1 });
auditLogSchema.index({ type: 1, occurredAt: -1 });

export default (mongoose.models.AuditLog ||
  mongoose.model("AuditLog", auditLogSchema)) as mongoose.Model<any>;
