import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import {
  AUDIT_EVENTS,
  AUDIT_TYPES,
  AUDIT_TYPE_LIST,
} from "../constants/auditEvents.js";
import { HttpError } from "../utils/httpError.js";
import {
  cleanText,
  escapeRegex,
  paginated,
  parsePagination,
} from "../utils/adminPortalUtils.js";
import { auditLogDto } from "./adminPortalShapers.js";

function parseDate(value, endOfDay = false) {
  if (!value) return null;
  const raw =
    endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? `${value}T23:59:59.999Z`
      : value;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function listAuditLogs(rawQuery = {}) {
  const { page, limit, skip } = parsePagination(rawQuery, { defaultLimit: 25 });
  const filter = {};
  const module = cleanText(rawQuery.module, 80);
  if (module) filter.module = module;
  const action = cleanText(rawQuery.action, 120);
  if (action) filter.action = action;
  const type = cleanText(rawQuery.type, 20);
  if (type) {
    if (!AUDIT_TYPE_LIST.includes(type))
      throw new HttpError(400, "Choose a valid event type.");
    // Rows written before the type field existed are all changes.
    filter.type =
      type === AUDIT_TYPES.ACTION ? { $in: [AUDIT_TYPES.ACTION, null] } : type;
  }
  if (rawQuery.adminId) {
    if (!mongoose.isValidObjectId(rawQuery.adminId))
      throw new HttpError(400, "Choose a valid administrator filter.");
    filter.adminId = rawQuery.adminId;
  }
  const from = parseDate(rawQuery.from);
  const to = parseDate(rawQuery.to, true);
  if ((rawQuery.from && !from) || (rawQuery.to && !to))
    throw new HttpError(400, "Choose a valid date range.");
  if (from || to) {
    filter.occurredAt = {
      ...(from ? { $gte: from } : {}),
      ...(to ? { $lte: to } : {}),
    };
  }
  const search = cleanText(rawQuery.search);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      { actorName: rx },
      { actorEmail: rx },
      { action: rx },
      { targetLabel: rx },
      { targetId: rx },
      { ip: rx },
    ];
  }

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ occurredAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return paginated(logs.map(auditLogDto), total, page, limit);
}

export async function getAuditLog(id) {
  if (!mongoose.isValidObjectId(id))
    throw new HttpError(404, "Audit record not found");
  const log = await AuditLog.findById(id).lean();
  if (!log) throw new HttpError(404, "Audit record not found");
  return auditLogDto(log);
}

export async function auditOptions() {
  const [modules, actions, admins] = await Promise.all([
    AuditLog.distinct("module"),
    AuditLog.distinct("action"),
    AuditLog.aggregate([
      { $match: { adminId: { $ne: null } } },
      {
        $group: {
          _id: "$adminId",
          name: { $first: "$actorName" },
          email: { $first: "$actorEmail" },
        },
      },
      { $sort: { name: 1 } },
    ]),
  ]);
  // Always offer the read/export events, even before the first one has been recorded.
  const knownEvents = Object.values(AUDIT_EVENTS);
  return {
    types: AUDIT_TYPE_LIST,
    modules: [
      ...new Set([...modules, ...knownEvents.map((event) => event.module)]),
    ]
      .filter(Boolean)
      .sort(),
    actions: [
      ...new Set([...actions, ...knownEvents.map((event) => event.action)]),
    ]
      .filter(Boolean)
      .sort(),
    admins: admins.map((admin) => ({
      id: String(admin._id),
      name: admin.name || "",
      email: admin.email || "",
    })),
  };
}
