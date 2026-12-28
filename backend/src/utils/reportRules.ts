import crypto from "node:crypto";
import { ROLES } from "../constants/roles.js";
import { HttpError } from "./httpError.js";
import { APPEAL_MAX_CHARS } from "./appealRules.js";

// Pure, dependency-free rules for user-filed reports (unit-testable without a DB).

export const REPORT_REASON_MIN = 3;
// The longest text a user can file. The report form's character counter uses the same number
// (REPORT_REASON_MAX in frontend/src/services/reports.ts: keep the two equal).
export const REPORT_REASON_MAX = 1000;
// Ceiling stored on Report.description. Appeals live in the same collection and may be longer than
// a report, so this is derived from both limits and cannot drift from them.
export const REPORT_DESCRIPTION_MAX = Math.max(REPORT_REASON_MAX, APPEAL_MAX_CHARS);
// DB-backed ceiling on top of the HTTP limiter, so a restart or a second server
// instance cannot reset a spammer's count.
export const MAX_REPORTS_PER_DAY = 20;

// Who may report what. A worker reports a job or an employer; an employer
// reports a worker or a job (never their own).
export const ALLOWED_TARGETS = Object.freeze({
  [ROLES.WORKER]: ["job", "employer"],
  [ROLES.EMPLOYER]: ["worker", "job"],
});

// ── Categories ──────────────────────────────────────────────────────────────────────────────
// Every category a person can pick when filing. "appeal" is NOT here: it is internal and set only
// by the appeal flow. Old values stay valid so reports filed earlier still load.
export const REPORTABLE_CATEGORIES = Object.freeze([
  "payment",
  "safety",
  "harassment",
  "fraud",
  "asking_for_money",
  "fake_job",
  "wrong_info",
  "spam",
  "no_show",
  "misconduct",
  "job_content",
  "other",
]);

// What each kind of target can be reported for. The role rules (who may report whom) stay in
// ALLOWED_TARGETS below; this narrows the reason to what makes sense for the target.
export const CATEGORIES_BY_TARGET = Object.freeze({
  // A worker reported by an employer.
  worker: ["no_show", "harassment", "safety", "asking_for_money", "fraud", "misconduct", "spam", "other"],
  // An employer reported by a worker.
  employer: ["payment", "safety", "harassment", "asking_for_money", "fraud", "misconduct", "spam", "other"],
  // A job (by a worker or another employer). job_content is the default when none is chosen.
  job: ["fake_job", "asking_for_money", "wrong_info", "safety", "fraud", "spam", "job_content", "other"],
});

/**
 * Validates the category the reporter picked. Nothing picked (older clients) returns undefined and
 * the caller falls back to the target's default. A category that is unknown, internal ("appeal"),
 * or not valid for this kind of target is a 400.
 */
export function resolveCategory(targetType, category) {
  if (category === undefined || category === null || category === "") return undefined;
  if (typeof category !== "string" || !(CATEGORIES_BY_TARGET[targetType] || []).includes(category))
    throw new HttpError(400, "Please choose a valid reason for this report.");
  return category;
}

// ── Priority and review deadlines ───────────────────────────────────────────────────────────
// Priority comes from the category, never from how many people reported something, so mass
// reporting cannot push anyone up the queue. "other" (and any unknown category) falls back to
// the platform's default priority setting.
export const CATEGORY_PRIORITY = Object.freeze({
  safety: "critical",
  harassment: "critical",
  fraud: "high",
  asking_for_money: "high",
  payment: "high",
  fake_job: "medium",
  no_show: "medium",
  misconduct: "medium",
  job_content: "medium",
  wrong_info: "low",
  spam: "low",
});

// Hours an admin has to review a report, by priority.
export const REVIEW_DEADLINE_HOURS = Object.freeze({ critical: 24, high: 48, medium: 72, low: 168 });
export const MIN_DEADLINE_HOURS = 1;
export const MAX_DEADLINE_HOURS = 720;
export const OUTCOME_MESSAGE_MIN = 5;
export const OUTCOME_MESSAGE_MAX = 1000;
export const REPORT_DETAILS_MIN = 3;
export const REPORT_DETAILS_MAX = 1000;
export const SUBJECT_REPLY_MIN = 5;
export const SUBJECT_REPLY_MAX = 1000;
export const SUBJECT_REPLY_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

const HOUR_MS = 60 * 60 * 1000;

export function normalizeDeadlineHours(raw) {
  const out = { ...REVIEW_DEADLINE_HOURS };
  if (!raw || typeof raw !== "object") return out;
  for (const priority of Object.keys(REVIEW_DEADLINE_HOURS)) {
    if (raw[priority] !== undefined) {
      const n = Number(raw[priority]);
      if (Number.isInteger(n) && n >= MIN_DEADLINE_HOURS && n <= MAX_DEADLINE_HOURS) out[priority] = n;
    }
  }
  return out;
}

export const priorityForCategory = (category, fallback = "medium") => CATEGORY_PRIORITY[category] || fallback;

export const dueAtFor = (priority, from = new Date(), deadlineHours = REVIEW_DEADLINE_HOURS) => {
  const hoursMap = normalizeDeadlineHours(deadlineHours);
  const hours = hoursMap[priority] || hoursMap.medium || REVIEW_DEADLINE_HOURS.medium;
  return new Date(new Date(from).getTime() + hours * HOUR_MS);
};

/** Deadline of a stored report. Reports saved before deadlines existed are worked out from their priority. */
export const reportDueAt = (report, deadlineHours = REVIEW_DEADLINE_HOURS) =>
  report?.dueAt
    ? new Date(report.dueAt)
    : report?.submittedAt
      ? dueAtFor(report.priority, report.submittedAt, deadlineHours)
      : null;

/** Still waiting for a decision after its deadline. Appeals have their own flow and are never flagged. */
export function isOverdue(report, now = new Date(), deadlineHours = REVIEW_DEADLINE_HOURS) {
  if (!report || report.type === "appeal") return false;
  if (report.status !== "open" && report.status !== "under_review") return false;
  const due = reportDueAt(report, deadlineHours);
  return !!due && due.getTime() < new Date(now).getTime();
}

export function cleanOutcomeMessage(input, { required = false, label = "message" } = {}) {
  if (input === undefined || input === null) {
    if (required) throw new HttpError(400, `Add a short ${label} before closing this report.`);
    return "";
  }
  if (typeof input !== "string") throw new HttpError(400, `The ${label} must be text.`);
  const cleaned = input.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (required && cleaned.length < OUTCOME_MESSAGE_MIN)
    throw new HttpError(400, `Write a short ${label} (at least ${OUTCOME_MESSAGE_MIN} characters).`);
  if (cleaned.length > OUTCOME_MESSAGE_MAX)
    throw new HttpError(400, `The ${label} must be ${OUTCOME_MESSAGE_MAX} characters or fewer.`);
  return cleaned;
}

export function cleanBoundedText(input, { min = 3, max = 1000, label = "text" } = {}) {
  if (typeof input !== "string") throw new HttpError(400, `Please enter ${label}.`);
  const cleaned = input.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length < min)
    throw new HttpError(400, `${label.charAt(0).toUpperCase() + label.slice(1)} must be at least ${min} characters.`);
  if (cleaned.length > max)
    throw new HttpError(400, `${label.charAt(0).toUpperCase() + label.slice(1)} must be ${max} characters or fewer.`);
  return cleaned;
}

export function canEditSubjectReply(reply, now = new Date()) {
  if (!reply || !reply.text || !reply.createdAt) return false;
  if ((reply.editCount || 0) >= 1) return false;
  return new Date(now).getTime() - new Date(reply.createdAt).getTime() <= SUBJECT_REPLY_EDIT_WINDOW_MS;
}

// ── Lifecycle ───────────────────────────────────────────────────────────────────────────────
// Submitted -> Under review -> Action taken or Dismissed -> Appeal window -> Closed.
// `status` keeps its four stored values (open, under_review, resolved, rejected). The last two
// stages are worked out from the time the report was decided, so no status is renamed.
export const APPEAL_WINDOW_DAYS = 14;
export const MIN_APPEAL_WINDOW_DAYS = 1;
export const MAX_APPEAL_WINDOW_DAYS = 90;
export const STRIKE_EXPIRY_DAYS = 90;
export const STRIKE_REVIEW_THRESHOLD = 3;
export const SERIAL_REPORTER_WINDOW_DAYS = 90;
export const SERIAL_REPORTER_MIN_REPORTS = 5;
export const SERIAL_REPORTER_DISMISSED_PCT = 70;
export const RETALIATION_WINDOW_DAYS = 14;
export const REPORT_FLAG_TYPES = Object.freeze(["serial_reporter", "possible_retaliation"]);
export const SUSPENSION_DURATION_DAYS = Object.freeze({
  "7d": 7,
  "30d": 30,
  permanent: null,
});
const DAY_MS = 24 * HOUR_MS;

export const appealDeadlineFor = (decidedAt = new Date(), days = APPEAL_WINDOW_DAYS) =>
  new Date(new Date(decidedAt).getTime() + days * DAY_MS);

export const strikeExpiresAt = (from = new Date(), days = STRIKE_EXPIRY_DAYS) =>
  new Date(new Date(from).getTime() + days * DAY_MS);

export function suspendedUntilFor(duration = "permanent", from = new Date()) {
  if (!(duration in SUSPENSION_DURATION_DAYS))
    throw new HttpError(400, "Choose a valid suspension duration (7d, 30d, or permanent).");
  const days = SUSPENSION_DURATION_DAYS[duration];
  return days === null ? null : new Date(new Date(from).getTime() + days * DAY_MS);
}

export function isStrikeActive(strike, now = new Date()) {
  if (!strike || strike.removedAt) return false;
  return !!strike.expiresAt && new Date(strike.expiresAt).getTime() > new Date(now).getTime();
}

export function suggestedEnforcementRung({ activeStrikes = 0, isJob = false, jobSuspended = false } = {}) {
  if (activeStrikes >= STRIKE_REVIEW_THRESHOLD) return "suspend_account_30d";
  if (activeStrikes >= 1) return isJob && !jobSuspended ? "suspend_job" : "suspend_account_7d";
  return "warn";
}

/**
 * Pure serial-reporter check: flags when total90d >= minReports AND dismissed share > thresholdPct.
 * Never reduces priority and never blocks filing.
 */
export function evaluateSerialReporter({
  total90d = 0,
  dismissed90d = 0,
  minReports = SERIAL_REPORTER_MIN_REPORTS,
  dismissedPctThreshold = SERIAL_REPORTER_DISMISSED_PCT,
} = {}) {
  if (total90d <= 0) return { flagged: false, total90d: 0, dismissed90d: 0, dismissedPct: 0 };
  const exactPct = (dismissed90d / total90d) * 100;
  const dismissedPct = Math.round(exactPct * 10) / 10;
  const flagged = total90d >= minReports && exactPct > dismissedPctThreshold;
  return { flagged, total90d, dismissed90d, dismissedPct };
}

export function lifecycleStage(report, now = new Date()) {
  if (!report) return "submitted";
  const decided = report.status === "resolved" || report.status === "rejected";
  if (!decided) return report.status === "under_review" ? "under_review" : "submitted";
  // Appeals are decided by an admin and have no appeal window of their own.
  if (report.type === "appeal") return "closed";
  const decidedAt = report.closedAt || report.resolvedAt || report.updatedAt;
  const deadline = report.appealDeadline
    ? new Date(report.appealDeadline)
    : decidedAt
      ? appealDeadlineFor(decidedAt)
      : null;
  return deadline && deadline.getTime() > new Date(now).getTime() ? "appeal_window" : "closed";
}

// Reports in these categories can put the reporter at risk if the reported person learns of
// them early. The reported person is told nothing until an admin takes an action that needs
// them to know (a warning, a suspension). A dismissed report is never disclosed.
export const DELAYED_DISCLOSURE_CATEGORIES = Object.freeze(["safety", "harassment"]);

export const isDelayedDisclosure = (category) => DELAYED_DISCLOSURE_CATEGORIES.includes(category);

/**
 * May the reported person know this report exists? Normal reports: always. Safety and
 * harassment reports: only once an admin has sent them a warning or action notice. The
 * automatic "outcome" notice does not count, otherwise closing a report would disclose it.
 */
export function isDisclosedToSubject(report) {
  if (!isDelayedDisclosure(report?.category)) return true;
  return (report?.subjectNotices || []).some((n) => n.kind !== "outcome");
}

export function cleanReason(input) {
  if (typeof input !== "string")
    throw new HttpError(400, "Please tell us why you are reporting this");
  const reason = input
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (reason.length < REPORT_REASON_MIN)
    throw new HttpError(400, "Please tell us why you are reporting this");
  if (reason.length > REPORT_REASON_MAX)
    throw new HttpError(
      400,
      `Reason is too long (max ${REPORT_REASON_MAX} characters)`,
    );
  return reason;
}

export function assertTargetAllowed(role, targetType) {
  if (!ALLOWED_TARGETS[role]?.includes(targetType))
    throw new HttpError(
      400,
      `${role === ROLES.EMPLOYER ? "Employers" : "Workers"} cannot report a ${targetType}.`,
    );
}

export function referenceFor(now = new Date()) {
  const day = now.toISOString().slice(2, 10).replace(/-/g, "");
  return `RPT-${day}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}
