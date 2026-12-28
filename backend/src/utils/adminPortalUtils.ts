// Shared helpers for the hybrid Admin portal API (mounted at /api/admin/portal).
// Everything here is pure and unit-testable; database access lives in services.

export const PAGINATION_DEFAULT = 20;
export const PAGINATION_MAX = 100;

export const escapeRegex = (value) =>
  String(value ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const cleanText = (value, max = 200) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export function toInt(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

export function parsePagination(query: any = {}, { defaultLimit = PAGINATION_DEFAULT } = {}) {
  const page = toInt(query.page, 1, { min: 1, max: 1_000_000 });
  const limit = toInt(query.limit, defaultLimit, { min: 1, max: PAGINATION_MAX });
  return { page, limit, skip: (page - 1) * limit };
}

export function paginationMeta(total, page, limit) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    pages,
    hasNext: page < pages,
    hasPrevious: page > 1,
  };
}

export const paginated = (data, total, page, limit) => ({
  data,
  pagination: paginationMeta(total, page, limit),
});

export const pickLang = (field) =>
  field?.en || field?.hi || field?.mr || (typeof field === "string" ? field : "");

export const splitSkills = (skills) =>
  typeof skills === "string"
    ? skills
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : Array.isArray(skills)
      ? skills
      : [];

export const numberOr = (value, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

export function textSearch(value, fields) {
  const search = cleanText(value);
  if (!search) return {};
  const rx = new RegExp(escapeRegex(search), "i");
  return { $or: fields.map((field) => ({ [field]: rx })) };
}

export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function dayKey(date) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function buildDayBuckets(days, end = new Date()) {
  const endDay = startOfDay(end);
  return Array.from({ length: days }, (_, i) => dayKey(addDays(endDay, i - (days - 1))));
}

export function parseDateRange(from, to, defaultDays = 30) {
  const end = to ? new Date(to) : new Date();
  const start = from ? new Date(from) : addDays(startOfDay(end), -(defaultDays - 1));
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()))
    return { error: "Invalid date range" };
  if (start > end) return { error: "The start date must be before the end date" };
  const days = Math.max(1, Math.ceil(((startOfDay(end) as any) - (startOfDay(start) as any)) / 86_400_000) + 1);
  return { start, end, days };
}

// ── Application / work status mapping ────────────────────────────────────────
// Original HireMate lifecycle → Admin portal vocabulary.
export const ADMIN_APPLICATION_STATUS = Object.freeze({
  pending: "pending",
  accepted: "shortlisted",
  confirmed: "hired",
  on_the_way: "hired",
  arrived: "hired",
  completed: "hired",
  declined: "rejected",
  rejected: "rejected",
  withdrawn: "withdrawn",
  cancelled: "withdrawn",
});

export const APPLICATION_STATUS_DB_FILTERS = Object.freeze({
  pending: ["pending"],
  shortlisted: ["accepted"],
  hired: ["confirmed", "on_the_way", "arrived", "completed"],
  rejected: ["declined", "rejected"],
  withdrawn: ["withdrawn", "cancelled"],
});

export const WORK_ACTIVE_DB = ["confirmed", "on_the_way", "arrived"];
export const WORK_COMPLETED_DB = ["completed"];
export const WORK_CANCELLED_DB = ["cancelled"];
export const WORK_STATUS_DB_FILTERS = Object.freeze({
  active: WORK_ACTIVE_DB,
  completed: WORK_COMPLETED_DB,
  cancelled: WORK_CANCELLED_DB,
});

export const adminApplicationStatus = (status) =>
  ADMIN_APPLICATION_STATUS[status] || "pending";

export function deriveWorkStatus(application) {
  if (!application) return "not_started";
  if (application.status === "cancelled") return "cancelled";
  if (application.status === "completed" || application.isCompleted) return "completed";
  if (WORK_ACTIVE_DB.includes(application.status)) return "active";
  return "not_started";
}

export function timelineAt(application, event) {
  const entries = Array.isArray(application?.timeline) ? application.timeline : [];
  const hit = entries.find((entry) => entry.event === event);
  return hit?.at || null;
}

export function appliedAt(application) {
  return application?.appliedAt || application?.createdAt || null;
}

export function workStartedAt(application) {
  return (
    application?.workStartedAt ||
    timelineAt(application, "confirmed") ||
    timelineAt(application, "on_the_way") ||
    timelineAt(application, "arrived") ||
    null
  );
}

export function workCompletedAt(application) {
  return (
    application?.workCompletedAt ||
    application?.completedAt ||
    timelineAt(application, "completed") ||
    null
  );
}

export function workCancelledAt(application) {
  return (
    application?.workCancelledAt ||
    timelineAt(application, "cancelled") ||
    application?.updatedAt ||
    null
  );
}

// ── Job mapping ──────────────────────────────────────────────────────────────
export const JOB_TYPE_TO_ADMIN = Object.freeze({
  one_day: "daily_wage",
  multi_day: "daily_wage",
  part_time: "part_time",
  full_time: "full_time",
  contract: "contract",
});

export const JOB_LIFECYCLE_TO_ADMIN = Object.freeze({
  active: "open",
  closed: "closed",
  filled: "filled",
  completed: "closed",
});

export const adminJobType = (value) => JOB_TYPE_TO_ADMIN[value] || "daily_wage";
export const adminJobLifecycle = (value) => JOB_LIFECYCLE_TO_ADMIN[value] || "open";

export const jobTitle = (job) => pickLang(job?.jobTitle) || "Untitled job";
export const jobLocation = (job) =>
  pickLang(job?.location) || job?.city || job?.addressLine || "Location not set";
export const jobDescription = (job) => pickLang(job?.description) || job?.summary || "";

export const salaryPeriod = (unit) =>
  unit === "month" || unit === "week" || unit === "hour" || unit === "day" ? unit : "day";

// CSV injection ("formula injection") defence. A spreadsheet treats a cell that starts with
// = + - @ (or a tab / line break) as a formula, so user-controlled text such as a worker name
// of `=HYPERLINK(...)` could run when an admin opens the export. Such text cells get a leading
// apostrophe, which makes Excel / Sheets / LibreOffice show them as plain text.
// Exceptions that are safe and common: real numbers (typeof number) and phone-style values
// such as "+91 98765 43210" - digits, spaces, dots, hyphens and parentheses only.
const FORMULA_START = /^[\s\u0000-\u001f]*[=+\-@]/;
const FORMULA_CONTROL_START = /^[\t\r\n]/;
const PHONE_LIKE = /^[+-]\d[\d\s().-]*$/;

export function csvSafeText(value) {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const text = String(value);
  if (PHONE_LIKE.test(text)) return text;
  if (FORMULA_CONTROL_START.test(text) || FORMULA_START.test(text)) return `'${text}`;
  return text;
}

export const toCsv = (rows, columns) => {
  const escape = (value) => {
    const text = csvSafeText(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [
    columns.map((c) => escape(c.label)).join(","),
    ...rows.map((row) => columns.map((c) => escape(c.value(row))).join(",")),
  ].join("\r\n");
};

export function countBy(rows, selector) {
  const map = new Map();
  for (const row of rows) {
    const key = selector(row);
    if (!key) continue;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return [...map.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}
