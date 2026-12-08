import mongoose from "mongoose";
import Report from "../models/Report.js";
import { HttpError } from "../utils/httpError.js";
import {
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
} from "../utils/adminPortalUtils.js";
import { auditFromRequest } from "./adminAuditService.js";
import { notifyReportClosed } from "./notificationService.js";

const REPORT_STATUSES = ["open", "under_review", "resolved", "rejected"];

// Admin-only shape: the reporter's identity is shown here and nowhere else.
export const reportDto = (report) => ({
  id: String(report._id),
  reference: report.reference,
  category: report.category,
  reporterType: report.reporterType,
  reporterId: report.reporterId ? String(report.reporterId) : "",
  reporterName: report.reporterName || "",
  reporterEmail: report.reporterEmail || "",
  reporterPhone: report.reporterPhone || "",
  subjectType: report.subjectType,
  subjectId: report.subjectId ? String(report.subjectId) : "",
  subjectLabel: report.subjectLabel || "",
  description: report.description,
  attachments: report.attachments || [],
  status: report.status,
  priority: report.priority,
  assignedTo: report.assignedTo
    ? {
        name: report.assignedTo.name || report.assignedToName || "",
        email: report.assignedTo.email || "",
      }
    : undefined,
  assignedToName: report.assignedTo?.name || report.assignedToName || "",
  resolution: report.resolution || "",
  notes: (report.notes || []).map((note) => ({
    note: note.note,
    authorName: note.authorName,
    createdAt: note.createdAt,
  })),
  timeline: report.timeline || [],
  submittedAt: report.submittedAt,
  resolvedAt: report.resolvedAt || null,
  noteCount: (report.notes || []).length,
});

export async function listReports(rawQuery = {}) {
  const { page, limit, skip } = parsePagination(rawQuery);
  const filter = {};
  if (REPORT_STATUSES.includes(rawQuery.status))
    filter.status = rawQuery.status;
  if (["low", "medium", "high", "critical"].includes(rawQuery.priority))
    filter.priority = rawQuery.priority;
  const category = cleanText(rawQuery.category, 80);
  if (category) filter.category = category;
  const search = cleanText(rawQuery.search);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { reference: rx },
      { reporterName: rx },
      { reporterEmail: rx },
      { reporterPhone: rx },
      { subjectLabel: rx },
      { description: rx },
    ];
  }

  const [rows, total] = await Promise.all([
    Report.find(filter)
      .sort({ submittedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Report.countDocuments(filter),
  ]);

  return paginated(rows.map(reportDto), total, page, limit);
}

export async function getReportDetail(id) {
  if (!mongoose.isValidObjectId(id))
    throw new HttpError(404, "Report not found");
  const report = await Report.findById(id)
    .populate("assignedTo", "name email")
    .lean();
  if (!report) throw new HttpError(404, "Report not found");
  return reportDto(report);
}

export async function updateReportStatus(req) {
  const report = await Report.findById(req.params.id);
  if (!report) throw new HttpError(404, "Report not found");

  const status = req.body?.status;
  if (!["under_review", "resolved", "rejected"].includes(status))
    throw new HttpError(400, "Choose a valid report status.");
  if (report.status === "resolved" || report.status === "rejected")
    throw new HttpError(409, "This report is closed and cannot be changed.");

  const note = cleanText(req.body?.note, 2000);
  const resolution = cleanText(req.body?.resolution, 3000);
  if (status === "rejected" && note.length < 5)
    throw new HttpError(
      400,
      "Add a short reason before rejecting this report.",
    );
  if (status === "resolved" && resolution.length < 5)
    throw new HttpError(
      400,
      "Add a resolution summary before resolving this report.",
    );

  const previous = report.status;
  report.status = status;
  report.assignedTo = req.admin?._id;
  report.assignedToName = req.admin?.name || "";
  if (status === "resolved") {
    report.resolvedAt = new Date();
    report.resolution = resolution;
  }
  if (resolution) report.resolution = resolution;
  report.timeline.push({
    action: `status:${status}`,
    detail: note || resolution,
    actor: req.admin?.name || "Admin",
    at: new Date(),
  });
  if (note) {
    report.notes.push({
      note,
      authorName: req.admin?.name || "Admin",
      adminId: req.admin?._id,
      createdAt: new Date(),
    });
  }
  await report.save();

  // Resolve / dismiss: tell the reporter in-app (never throws; deduped per report).
  if (status === "resolved" || status === "rejected")
    await notifyReportClosed(report);

  await auditFromRequest(req, {
    action: `report.${status}`,
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: { previousStatus: previous, status, note, resolution },
  });

  return { status: report.status };
}

export async function assignReport(req) {
  const report = await Report.findById(req.params.id);
  if (!report) throw new HttpError(404, "Report not found");
  if (report.status === "resolved" || report.status === "rejected")
    throw new HttpError(409, "This report is closed and cannot be reassigned.");

  const assignToSelf = req.body?.assignToSelf !== false;
  if (!assignToSelf && req.body?.adminId) {
    if (!mongoose.isValidObjectId(req.body.adminId))
      throw new HttpError(400, "Choose a valid administrator.");
    const Admin = (await import("../models/Admin.js")).default;
    const admin = await Admin.findById(req.body.adminId).lean();
    if (!admin) throw new HttpError(404, "Administrator not found");
    report.assignedTo = admin._id;
    report.assignedToName = admin.name;
  } else {
    report.assignedTo = req.admin?._id;
    report.assignedToName = req.admin?.name || "";
  }
  report.timeline.push({
    action: "assigned",
    detail: report.assignedToName,
    actor: req.admin?.name || "Admin",
    at: new Date(),
  });
  await report.save();

  await auditFromRequest(req, {
    action: "report.assigned",
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
    details: { assignedToName: report.assignedToName },
  });

  return { assignedToName: report.assignedToName };
}

export async function addReportNote(req) {
  const report = await Report.findById(req.params.id);
  if (!report) throw new HttpError(404, "Report not found");
  const note = cleanText(req.body?.note, 2000);
  if (note.length < 2) throw new HttpError(400, "Write a short note first.");

  report.notes.push({
    note,
    authorName: req.admin?.name || "Admin",
    adminId: req.admin?._id,
    createdAt: new Date(),
  });
  report.timeline.push({
    action: "note_added",
    detail: note,
    actor: req.admin?.name || "Admin",
    at: new Date(),
  });
  await report.save();

  await auditFromRequest(req, {
    action: "report.note_added",
    module: "reports",
    targetType: "report",
    targetId: report._id,
    targetLabel: report.reference,
  });

  return report.notes[report.notes.length - 1];
}
