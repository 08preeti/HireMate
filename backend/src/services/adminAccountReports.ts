import Report from "../models/Report.js";
import Strike from "../models/Strike.js";
import Setting from "../models/Setting.js";
import {
  SERIAL_REPORTER_DISMISSED_PCT,
  SERIAL_REPORTER_MIN_REPORTS,
  SERIAL_REPORTER_WINDOW_DAYS,
  STRIKE_REVIEW_THRESHOLD,
  evaluateSerialReporter,
} from "../utils/reportRules.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function reporterStandingForAccount(type, id) {
  const [setting, cutoff] = [
    await (Setting as any).findOne({ key: "platform" })
      .select("moderation.serialReporterMinReports moderation.serialReporterDismissedPct")
      .lean(),
    new Date(Date.now() - SERIAL_REPORTER_WINDOW_DAYS * DAY_MS),
  ];
  const rawMin = Number(setting?.moderation?.serialReporterMinReports);
  const rawPct = Number(setting?.moderation?.serialReporterDismissedPct);
  const minReports = Number.isInteger(rawMin) && rawMin >= 1 && rawMin <= 100 ? rawMin : SERIAL_REPORTER_MIN_REPORTS;
  const dismissedPctThreshold =
    Number.isInteger(rawPct) && rawPct >= 1 && rawPct <= 100 ? rawPct : SERIAL_REPORTER_DISMISSED_PCT;

  const scope = {
    type: { $ne: "appeal" },
    reporterType: type,
    reporterId: id,
    submittedAt: { $gte: cutoff },
  };
  const [total90d, dismissed90d] = await Promise.all([
    Report.countDocuments(scope),
    Report.countDocuments({
      ...scope,
      status: "rejected",
      $or: [{ withdrawnAt: null }, { withdrawnAt: { $exists: false } }],
    }),
  ]);
  const evaluated = evaluateSerialReporter({ total90d, dismissed90d, minReports, dismissedPctThreshold });
  return {
    total90d: evaluated.total90d,
    dismissed90d: evaluated.dismissed90d,
    dismissedPct: evaluated.dismissedPct,
    serialReporterFlag: evaluated.flagged,
  };
}

/**
 * Reports filed against a worker or employer (for a job report: against the job's owner).
 * Shown on the admin profile pages so a reviewer sees an account's report history at a glance.
 * Kept in its own file so the worker / employer services can use it without import cycles.
 */
export async function strikesForAccount(type, id, now = new Date()) {
  const rows = await (Strike as any).find({
    accountType: type,
    accountId: id,
    removedAt: null,
    expiresAt: { $gt: now },
  })
    .sort({ createdAt: -1 })
    .lean();
  return {
    activeCount: rows.length,
    reviewFlag: rows.length >= STRIKE_REVIEW_THRESHOLD,
    items: rows.map((s) => ({
      id: String(s._id),
      reportRef: s.reportRef,
      reason: s.reason || "",
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
    })),
  };
}
export async function reportsAgainstAccount(type, id, limit = 10) {
  const filter = {
    type: { $ne: "appeal" },
    $or: [
      { targetAccountType: type, targetAccountId: id },
      // Reports saved before targetAccount existed: the subject itself is this account.
      { targetAccountId: { $exists: false }, subjectType: type, subjectId: id },
    ],
  };
  const [rows, total, open] = await Promise.all([
    (Report as any).find(filter)
      .sort({ submittedAt: -1, _id: -1 })
      .limit(limit)
      .select("reference status category subjectType subjectLabel submittedAt priority")
      .lean(),
    Report.countDocuments(filter),
    Report.countDocuments({ ...filter, status: { $in: ["open", "under_review"] } }),
  ]);
  return {
    total,
    open,
    items: rows.map((r) => ({
      id: String(r._id),
      reference: r.reference,
      status: r.status,
      category: r.category,
      subjectType: r.subjectType,
      subjectLabel: r.subjectLabel || "",
      priority: r.priority,
      submittedAt: r.submittedAt,
    })),
  };
}
