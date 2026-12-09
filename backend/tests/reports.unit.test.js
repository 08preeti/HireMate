import test from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_TARGETS,
  REPORT_REASON_MAX,
  assertTargetAllowed,
  cleanReason,
  referenceFor,
} from "../src/utils/reportRules.js";
import { HttpError } from "../src/utils/httpError.js";

const status = (fn) => {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof HttpError);
    return err.status;
  }
  return null;
};

test("reason must be text of a sensible length, and is cleaned", () => {
  assert.equal(status(() => cleanReason(undefined)), 400);
  assert.equal(status(() => cleanReason(42)), 400);
  assert.equal(status(() => cleanReason("  ab ")), 400);
  assert.equal(status(() => cleanReason("x".repeat(REPORT_REASON_MAX + 1))), 400);
  assert.equal(cleanReason("  Asked\n\tfor   money \u0000 upfront "), "Asked for money upfront");
});

test("workers report jobs/employers; employers report workers/jobs", () => {
  assert.deepEqual(ALLOWED_TARGETS.worker, ["job", "employer"]);
  assert.deepEqual(ALLOWED_TARGETS.employer, ["worker", "job"]);
  assert.equal(status(() => assertTargetAllowed("worker", "job")), null);
  assert.equal(status(() => assertTargetAllowed("worker", "employer")), null);
  assert.equal(status(() => assertTargetAllowed("worker", "worker")), 400);
  assert.equal(status(() => assertTargetAllowed("employer", "worker")), null);
  assert.equal(status(() => assertTargetAllowed("employer", "job")), null);
  assert.equal(status(() => assertTargetAllowed("employer", "employer")), 400);
  assert.equal(status(() => assertTargetAllowed("worker", "application")), 400);
  assert.equal(status(() => assertTargetAllowed(undefined, "job")), 400);
});

test("references look like RPT-YYMMDD-XXXXXX and are not repeated", () => {
  const ref = referenceFor(new Date("2026-12-07T10:00:00Z"));
  assert.match(ref, /^RPT-261207-[0-9A-F]{6}$/);
  assert.notEqual(referenceFor(), referenceFor());
});

test("report limiter: the 6th request in a window gets 429", async () => {
  process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/hiremate-test";
  process.env.JWT_SECRET ||= "test-only-secret-that-is-long-enough-for-unit-tests";
  const { default: express } = await import("express");
  const { reportLimiter, REPORT_RATE_LIMIT } = await import("../src/middleware/rateLimiter.js");

  const app = express();
  app.use((req, _res, next) => {
    req.auth = { id: req.get("x-user") || "u1", role: "worker" };
    next();
  });
  app.post("/r", reportLimiter, (_req, res) => res.json({ ok: true }));
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/r`;
  try {
    for (let i = 0; i < REPORT_RATE_LIMIT.max; i += 1)
      assert.equal((await fetch(url, { method: "POST" })).status, 200);
    const blocked = await fetch(url, { method: "POST" });
    assert.equal(blocked.status, 429);
    assert.match((await blocked.json()).message, /too quickly/i);
    // Another account is counted separately.
    const other = await fetch(url, { method: "POST", headers: { "x-user": "u2" } });
    assert.equal(other.status, 200);
  } finally {
    server.close();
  }
});

test("safety and harassment reports are not disclosed to the reported person until an admin acts", async () => {
  const { isDisclosedToSubject, isDelayedDisclosure } = await import("../src/utils/reportRules.js");
  assert.equal(isDelayedDisclosure("safety"), true);
  assert.equal(isDelayedDisclosure("harassment"), true);
  assert.equal(isDelayedDisclosure("payment"), false);

  // Normal categories (and old reports with no category) are always disclosed.
  assert.equal(isDisclosedToSubject({ category: "payment", subjectNotices: [] }), true);
  assert.equal(isDisclosedToSubject({ subjectNotices: [] }), true);

  // Sensitive ones stay hidden, and the automatic outcome notice does not reveal them.
  assert.equal(isDisclosedToSubject({ category: "harassment", subjectNotices: [] }), false);
  assert.equal(isDisclosedToSubject({ category: "safety", subjectNotices: [{ kind: "outcome" }] }), false);

  // A warning or suspension means the person has been told, so the report becomes visible.
  assert.equal(isDisclosedToSubject({ category: "safety", subjectNotices: [{ kind: "warning" }] }), true);
  assert.equal(isDisclosedToSubject({ category: "harassment", subjectNotices: [{ kind: "suspended" }] }), true);
});

test("priority follows the category and each priority has a review deadline", async () => {
  const { priorityForCategory, dueAtFor, REVIEW_DEADLINE_HOURS } = await import("../src/utils/reportRules.js");
  assert.equal(priorityForCategory("safety"), "critical");
  assert.equal(priorityForCategory("harassment"), "critical");
  assert.equal(priorityForCategory("fraud"), "high");
  assert.equal(priorityForCategory("payment"), "high");
  assert.equal(priorityForCategory("job_content"), "medium");
  // "other" and unknown categories use the fallback (the platform default).
  assert.equal(priorityForCategory("other", "low"), "low");
  assert.equal(priorityForCategory("nonsense", "high"), "high");
  assert.deepEqual({ ...REVIEW_DEADLINE_HOURS }, { critical: 24, high: 48, medium: 72, low: 168 });

  const from = new Date("2026-01-01T00:00:00Z");
  assert.equal(dueAtFor("critical", from).toISOString(), "2026-01-02T00:00:00.000Z");
  assert.equal(dueAtFor("low", from).toISOString(), "2026-01-08T00:00:00.000Z");
});

test("overdue means open or under review past the deadline; closed reports and appeals are never overdue", async () => {
  const { isOverdue, reportDueAt } = await import("../src/utils/reportRules.js");
  const now = new Date("2026-01-10T00:00:00Z");
  const old = new Date("2026-01-01T00:00:00Z");
  assert.equal(isOverdue({ status: "open", priority: "critical", submittedAt: old }, now), true);
  assert.equal(isOverdue({ status: "under_review", priority: "low", submittedAt: old }, now), true);
  assert.equal(isOverdue({ status: "open", priority: "low", submittedAt: new Date("2026-01-05T00:00:00Z") }, now), false);
  assert.equal(isOverdue({ status: "resolved", priority: "critical", submittedAt: old }, now), false);
  assert.equal(isOverdue({ status: "open", type: "appeal", priority: "critical", submittedAt: old }, now), false);
  // A stored deadline wins; reports without one are worked out from priority and submitted time.
  assert.equal(isOverdue({ status: "open", priority: "low", submittedAt: old, dueAt: new Date("2026-01-20T00:00:00Z") }, now), false);
  assert.equal(reportDueAt({ priority: "medium", submittedAt: old }).toISOString(), "2026-01-04T00:00:00.000Z");
});

test("categories: what can be filed, per target, and what is refused", async () => {
  const { REPORTABLE_CATEGORIES, CATEGORIES_BY_TARGET, resolveCategory, CATEGORY_PRIORITY } = await import("../src/utils/reportRules.js");
  assert.ok(!REPORTABLE_CATEGORIES.includes("appeal"), "appeal is internal, never filed by a person");
  for (const c of ["asking_for_money", "fake_job", "wrong_info", "spam", "payment", "no_show", "misconduct", "job_content"])
    assert.ok(REPORTABLE_CATEGORIES.includes(c), c);
  // Every per-target category is a real category, and every category fits at least one target.
  for (const list of Object.values(CATEGORIES_BY_TARGET)) for (const c of list) assert.ok(REPORTABLE_CATEGORIES.includes(c), c);
  for (const c of REPORTABLE_CATEGORIES) assert.ok(Object.values(CATEGORIES_BY_TARGET).some((l) => l.includes(c)), `${c} fits no target`);
  // Every category an employer or worker is offered has a defined priority (or uses the default for "other").
  for (const c of REPORTABLE_CATEGORIES) if (c !== "other") assert.ok(CATEGORY_PRIORITY[c], `${c} has no priority`);

  assert.equal(resolveCategory("job", undefined), undefined);
  assert.equal(resolveCategory("job", ""), undefined);
  assert.equal(resolveCategory("job", "fake_job"), "fake_job");
  assert.equal(resolveCategory("employer", "payment"), "payment");
  for (const [target, bad] of [["job", "payment"], ["worker", "fake_job"], ["worker", "appeal"], ["job", "nope"], ["job", 7], ["job", ["spam"]]])
    assert.throws(() => resolveCategory(target, bad), (err) => err instanceof HttpError && err.status === 400, `${target}/${bad}`);
});

test("new categories have the priorities from the design", async () => {
  const { priorityForCategory } = await import("../src/utils/reportRules.js");
  assert.equal(priorityForCategory("asking_for_money"), "high");
  assert.equal(priorityForCategory("fake_job"), "medium");
  assert.equal(priorityForCategory("wrong_info"), "low");
  assert.equal(priorityForCategory("spam"), "low");
});

test("one limit for report text: the stored ceiling can hold both a report and an appeal", async () => {
  const { REPORT_REASON_MAX, REPORT_DESCRIPTION_MAX } = await import("../src/utils/reportRules.js");
  const { APPEAL_MAX_CHARS } = await import("../src/utils/appealRules.js");
  assert.ok(REPORT_DESCRIPTION_MAX >= REPORT_REASON_MAX);
  assert.ok(REPORT_DESCRIPTION_MAX >= APPEAL_MAX_CHARS);
});

test("lifecycle: submitted, under review, appeal window, closed", async () => {
  const { lifecycleStage, appealDeadlineFor, APPEAL_WINDOW_DAYS } = await import("../src/utils/reportRules.js");
  const now = new Date("2026-02-01T00:00:00Z");
  const day = 86400000;
  assert.equal(APPEAL_WINDOW_DAYS, 14);
  assert.equal(lifecycleStage({ status: "open" }, now), "submitted");
  assert.equal(lifecycleStage({ status: "under_review" }, now), "under_review");

  const closedAt = new Date(now - 3 * day);
  assert.equal(lifecycleStage({ status: "resolved", closedAt, appealDeadline: appealDeadlineFor(closedAt) }, now), "appeal_window");
  assert.equal(lifecycleStage({ status: "rejected", closedAt: new Date(now - 20 * day), appealDeadline: appealDeadlineFor(new Date(now - 20 * day)) }, now), "closed");
  // Reports decided before these fields existed are judged from when they were resolved or last updated.
  assert.equal(lifecycleStage({ status: "resolved", resolvedAt: new Date(now - 2 * day) }, now), "appeal_window");
  assert.equal(lifecycleStage({ status: "resolved", resolvedAt: new Date(now - 30 * day) }, now), "closed");
  assert.equal(lifecycleStage({ status: "rejected" }, now), "closed"); // no dates at all: treat as closed
  // Appeals have no window of their own.
  assert.equal(lifecycleStage({ type: "appeal", status: "resolved", closedAt }, now), "closed");
});
