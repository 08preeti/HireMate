import crypto from "node:crypto";
import mongoose from "mongoose";
import Report from "../models/Report.js";
import { HttpError } from "../utils/httpError.js";
import { cleanText } from "../utils/adminPortalUtils.js";
import { isAccountBlocked } from "../utils/accountStatus.js";
import { isDisclosedToSubject } from "../utils/reportRules.js";
import { getModerationReportConfig } from "./reportService.js";
import {
  APPEAL_COOLDOWN_HOURS,
  APPEAL_MAX_CHARS,
  APPEAL_MIN_CHARS,
  appealEligibility,
} from "../utils/appealRules.js";

export { APPEAL_COOLDOWN_HOURS, APPEAL_MAX_CHARS, APPEAL_MIN_CHARS, appealEligibility };

// Appeals: a Worker / Employer explains why a suspension (account or job) or warning should be
// reversed. Stored as a Report of type "appeal" so it appears in the admin Reports queue.

const PENDING = ["open", "under_review"];
const DAY_MS = 24 * 60 * 60 * 1000;

const accountOf = (auth, user) => ({
  accountType: auth.role,
  accountId: user._id,
  name: auth.role === "employer" ? user.companyName : user.name,
  email: user.email || "",
});

const newReference = () =>
  `APL-${new Date().toISOString().slice(2, 10).replaceAll("-", "")}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

const appealDto = (report) =>
  report
    ? {
        reference: report.reference,
        kind: report.appeal?.kind || "account_suspension",
        sourceReportId: report.appeal?.sourceReportId ? String(report.appeal.sourceReportId) : null,
        sourceReportRef: report.appeal?.sourceReportRef || "",
        status: report.status,
        message: report.description,
        submittedAt: report.submittedAt,
        decision: report.appeal?.decision || null,
        decidedAt: report.appeal?.decidedAt || null,
        // The admin writes this text for the user (see Report model); internal notes are never exposed.
        decisionNote: report.appeal?.decisionNote || "",
      }
    : null;

const scopeFor = (accountId) => ({ type: "appeal", "appeal.accountId": accountId });

export async function getMyAppealState(auth, user) {
  const { accountId } = accountOf(auth, user);
  const suspended = user.status === "suspended" && isAccountBlocked(user);
  const accountScope = {
    ...scopeFor(accountId),
    $or: [{ "appeal.kind": "account_suspension" }, { "appeal.kind": { $exists: false } }],
  };
  const [latest, pending, lastDenied, actionAppeals] = await Promise.all([
    (Report as any).findOne(accountScope).sort({ submittedAt: -1, _id: -1 }).lean(),
    Report.exists({ ...accountScope, status: { $in: PENDING } }),
    (Report as any).findOne({ ...scopeFor(accountId), "appeal.decision": "denied" })
      .sort({ resolvedAt: -1 })
      .select("resolvedAt")
      .lean(),
    (Report as any).find({ ...scopeFor(accountId), "appeal.kind": { $in: ["warning", "job_suspension"] } })
      .sort({ submittedAt: -1, _id: -1 })
      .limit(20)
      .lean(),
  ]);
  const eligibility = appealEligibility({
    suspended,
    pending: !!pending,
    lastDeniedAt: lastDenied?.resolvedAt,
  });
  return {
    suspended,
    suspendedAt: user.suspendedAt || null,
    suspendedUntil: user.suspendedUntil || null,
    ...eligibility,
    appeal: appealDto(latest),
    actionAppeals: actionAppeals.map(appealDto),
  };
}

export async function submitAppeal(auth, user, body: any = {}) {
  const kind = body?.kind || "account_suspension";
  if (!["account_suspension", "warning", "job_suspension"].includes(kind))
    throw new HttpError(400, "Choose a valid appeal type.");

  const message = cleanText(body?.message, APPEAL_MAX_CHARS);
  if (message.length < APPEAL_MIN_CHARS)
    throw new HttpError(400, `Please explain your appeal in at least ${APPEAL_MIN_CHARS} characters.`);

  const { accountType, accountId, name, email } = accountOf(auth, user);

  if (kind === "account_suspension") {
    const state = await getMyAppealState(auth, user);
    if (!state.suspended)
      throw new HttpError(409, "Your account is not suspended, so there is nothing to appeal.");
    if (state.reason === "pending")
      throw new HttpError(409, "You already have an appeal under review. We will notify you of the decision.");
    if (state.reason === "cooldown")
      throw new HttpError(
        429,
        `Your last appeal was not approved. You can appeal again after ${new Date(state.retryAt).toUTCString()}.`,
        { retryAt: state.retryAt },
      );

    let actionAdminId = user.suspendedBy || undefined;
    if (!actionAdminId) {
      const src = await (Report as any).findOne({
        type: { $ne: "appeal" },
        targetAccountType: accountType,
        targetAccountId: accountId,
        "subjectNotices.kind": "suspended",
      })
        .sort({ submittedAt: -1 })
        .select("subjectNotices")
        .lean();
      const notice = [...(src?.subjectNotices || [])].reverse().find((n) => n.kind === "suspended");
      if (notice?.actionAdminId) actionAdminId = notice.actionAdminId;
    }

    let report;
    for (let attempt = 0; attempt < 3 && !report; attempt += 1) {
      try {
        report = await (Report as any).create({
          type: "appeal",
          reference: newReference(),
          category: "appeal",
          reporterType: accountType,
          reporterName: name || "",
          reporterEmail: email,
          subjectType: accountType,
          subjectId: accountId,
          subjectLabel: name || "",
          description: message,
          priority: "medium",
          appeal: {
            kind: "account_suspension",
            accountType,
            accountId,
            suspendedAt: user.suspendedAt,
            actionAdminId,
          },
          timeline: [{ action: "appeal_submitted", detail: "", actor: name || accountType }],
        });
      } catch (err) {
        if (err?.code !== 11000 || attempt === 2) throw err;
      }
    }
    return appealDto(report);
  }

  // Warning or job_suspension appeal
  const reportId = body?.reportId;
  const reportRef = body?.reportReference;
  const sourceQuery: any = {
    type: { $ne: "appeal" },
    $or: [
      { targetAccountType: accountType, targetAccountId: accountId },
      { targetAccountId: { $exists: false }, subjectType: accountType, subjectId: accountId },
    ],
  };
  if (reportId && mongoose.isValidObjectId(reportId)) sourceQuery._id = reportId;
  else if (typeof reportRef === "string" && reportRef.trim()) sourceQuery.reference = reportRef.trim();
  else throw new HttpError(400, "Specify the report you are appealing.");

  const source = await (Report as any).findOne(sourceQuery).lean();
  if (!source || !isDisclosedToSubject(source))
    throw new HttpError(404, "Report not found");

  const expectedNoticeKind = kind === "warning" ? "warning" : "job_suspended";
  const matchingNotice = [...(source.subjectNotices || [])]
    .reverse()
    .find((n) => n.kind === expectedNoticeKind);
  if (!matchingNotice)
    throw new HttpError(400, "This report has no matching action to appeal.");

  const { appealWindowDays } = await getModerationReportConfig();
  const now = Date.now();
  const actionWindowEnd = new Date(matchingNotice.at).getTime() + appealWindowDays * DAY_MS;
  const closeWindowEnd = source.appealDeadline ? new Date(source.appealDeadline).getTime() : null;
  if (actionWindowEnd <= now || (closeWindowEnd !== null && closeWindowEnd <= now))
    throw new HttpError(409, "The appeal window for this action has closed.");

  const [pendingSame, lastDenied] = await Promise.all([
    Report.exists({
      ...scopeFor(accountId),
      "appeal.kind": kind,
      "appeal.sourceReportId": source._id,
      status: { $in: PENDING },
    }),
    (Report as any).findOne({ ...scopeFor(accountId), "appeal.decision": "denied" })
      .sort({ resolvedAt: -1 })
      .select("resolvedAt")
      .lean(),
  ]);
  if (pendingSame)
    throw new HttpError(409, "You already have an appeal under review for this action.");
  const cooldown = appealEligibility({
    suspended: true,
    pending: false,
    lastDeniedAt: lastDenied?.resolvedAt,
    now,
  });
  if (cooldown.reason === "cooldown")
    throw new HttpError(
      429,
      `Your last appeal was not approved. You can appeal again after ${new Date(cooldown.retryAt).toUTCString()}.`,
      { retryAt: cooldown.retryAt },
    );

  let report;
  for (let attempt = 0; attempt < 3 && !report; attempt += 1) {
    try {
      report = await (Report as any).create({
        type: "appeal",
        reference: newReference(),
        category: "appeal",
        reporterType: accountType,
        reporterName: name || "",
        reporterEmail: email,
        subjectType: source.subjectType,
        subjectId: source.subjectId || accountId,
        subjectLabel: source.subjectLabel || name || "",
        description: message,
        priority: "medium",
        appeal: {
          kind,
          accountType,
          accountId,
          sourceReportId: source._id,
          sourceReportRef: source.reference,
          jobId: source.subjectType === "job" ? source.subjectId : undefined,
          actionAdminId: matchingNotice.actionAdminId || source.closedBy || source.assignedTo,
        },
        timeline: [{ action: "appeal_submitted", detail: `Source: ${source.reference}`, actor: name || accountType }],
      });
    } catch (err) {
      if (err?.code !== 11000 || attempt === 2) throw err;
    }
  }
  return appealDto(report);
}
