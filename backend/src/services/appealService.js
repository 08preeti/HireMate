import crypto from "node:crypto";
import Report from "../models/Report.js";
import { HttpError } from "../utils/httpError.js";
import { cleanText } from "../utils/adminPortalUtils.js";
import {
  APPEAL_COOLDOWN_HOURS,
  APPEAL_MAX_CHARS,
  APPEAL_MIN_CHARS,
  appealEligibility,
} from "../utils/appealRules.js";

export { APPEAL_COOLDOWN_HOURS, APPEAL_MAX_CHARS, APPEAL_MIN_CHARS, appealEligibility };

// Appeals: a suspended Worker / Employer explains why their account should be restored. The
// appeal is stored as a Report of type "appeal" so it appears in the admin Reports queue.

const PENDING = ["open", "under_review"];

const accountOf = (auth, user) => ({
  accountType: auth.role,
  accountId: user._id,
  name: auth.role === "employer" ? user.companyName : user.name,
  email: user.email || "",
});

const newReference = () =>
  `APL-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

const appealDto = (report) =>
  report
    ? {
        reference: report.reference,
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
  const suspended = user.status === "suspended";
  const [latest, pending, lastDenied] = await Promise.all([
    Report.findOne(scopeFor(accountId)).sort({ submittedAt: -1, _id: -1 }).lean(),
    Report.exists({ ...scopeFor(accountId), status: { $in: PENDING } }),
    Report.findOne({ ...scopeFor(accountId), "appeal.decision": "denied" })
      .sort({ resolvedAt: -1 })
      .select("resolvedAt")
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
    ...eligibility,
    appeal: appealDto(latest),
  };
}

export async function submitAppeal(auth, user, body = {}) {
  if (user.status !== "suspended") throw new HttpError(409, "Your account is not suspended, so there is nothing to appeal.");

  const message = cleanText(body?.message, APPEAL_MAX_CHARS);
  if (message.length < APPEAL_MIN_CHARS)
    throw new HttpError(400, `Please explain your appeal in at least ${APPEAL_MIN_CHARS} characters.`);

  const { accountType, accountId, name, email } = accountOf(auth, user);
  const state = await getMyAppealState(auth, user);
  if (state.reason === "pending")
    throw new HttpError(409, "You already have an appeal under review. We will notify you of the decision.");
  if (state.reason === "cooldown")
    throw new HttpError(429, `Your last appeal was not approved. You can appeal again after ${new Date(state.retryAt).toUTCString()}.`, {
      retryAt: state.retryAt,
    });

  let report;
  for (let attempt = 0; attempt < 3 && !report; attempt += 1) {
    try {
      report = await Report.create({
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
        appeal: { accountType, accountId, suspendedAt: user.suspendedAt },
        timeline: [{ action: "appeal_submitted", detail: "", actor: name || accountType }],
      });
    } catch (err) {
      if (err?.code !== 11000 || attempt === 2) throw err; // reference collision: try a new one
    }
  }
  return appealDto(report);
}
