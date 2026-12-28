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
  } catch (err: any) {
    assert.ok(err instanceof HttpError);
    return (err as any).status;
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
  app.use((req: any, _res, next) => {
    req.auth = { id: req.get("x-user") || "u1", role: "worker" };
    next();
  });
  app.post("/r", reportLimiter, (_req, res) => res.json({ ok: true }));
  const server = app.listen(0);
  const url = `http://127.0.0.1:${(server.address() as any).port}/r`;
  try {
    for (let i = 0; i < REPORT_RATE_LIMIT.max; i += 1)
      assert.equal((await fetch(url, { method: "POST" })).status, 200);
    const blocked = await fetch(url, { method: "POST" });
    assert.equal(blocked.status, 429);
    assert.match(((await blocked.json()) as any).message, /too quickly/i);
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
    assert.throws(() => resolveCategory(target, bad), (err: any) => err instanceof HttpError && (err as any).status === 400, `${target}/${bad}`);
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

  const closedAt = new Date((now as any) - 3 * day);
  assert.equal(lifecycleStage({ status: "resolved", closedAt, appealDeadline: appealDeadlineFor(closedAt) }, now), "appeal_window");
  assert.equal(lifecycleStage({ status: "rejected", closedAt: new Date((now as any) - 20 * day), appealDeadline: appealDeadlineFor(new Date((now as any) - 20 * day)) }, now), "closed");
  // Reports decided before these fields existed are judged from when they were resolved or last updated.
  assert.equal(lifecycleStage({ status: "resolved", resolvedAt: new Date((now as any) - 2 * day) }, now), "appeal_window");
  assert.equal(lifecycleStage({ status: "resolved", resolvedAt: new Date((now as any) - 30 * day) }, now), "closed");
  assert.equal(lifecycleStage({ status: "rejected" }, now), "closed"); // no dates at all: treat as closed
  // Appeals have no window of their own.
  assert.equal(lifecycleStage({ type: "appeal", status: "resolved", closedAt }, now), "closed");
});

test("Stage 1: role presets, custom deadline hours, and outcome message validation", async () => {
  const { ADMIN_PERMISSIONS, ADMIN_ROLE_PRESETS, hasAdminPermission, resolvePresetPermissions } = await import("../src/constants/adminRoles.js");
  const { cleanOutcomeMessage, dueAtFor, normalizeDeadlineHours } = await import("../src/utils/reportRules.js");

  assert.deepEqual([...ADMIN_ROLE_PRESETS.moderator], [ADMIN_PERMISSIONS.REPORTS_MANAGE]);
  assert.deepEqual([...ADMIN_ROLE_PRESETS.admin], [
    ADMIN_PERMISSIONS.REPORTS_MANAGE,
    ADMIN_PERMISSIONS.USERS_MANAGE,
    ADMIN_PERMISSIONS.JOBS_MANAGE,
  ]);
  assert.deepEqual(resolvePresetPermissions("moderator"), [ADMIN_PERMISSIONS.REPORTS_MANAGE]);
  assert.equal(resolvePresetPermissions("unknown"), null);

  const mod = { accountType: "staff_admin", status: "active", permissions: resolvePresetPermissions("moderator") };
  assert.equal(hasAdminPermission(mod, ADMIN_PERMISSIONS.REPORTS_MANAGE), true);
  assert.equal(hasAdminPermission(mod, ADMIN_PERMISSIONS.USERS_MANAGE), false);
  assert.equal(hasAdminPermission(mod, ADMIN_PERMISSIONS.JOBS_MANAGE), false);

  const custom = normalizeDeadlineHours({ critical: 12, high: 24, medium: 9999, low: -1 });
  assert.deepEqual(custom, { critical: 12, high: 24, medium: 72, low: 168 });
  const from = new Date("2026-01-01T00:00:00Z");
  assert.equal(dueAtFor("critical", from, custom).toISOString(), "2026-01-01T12:00:00.000Z");

  assert.throws(() => cleanOutcomeMessage("", { required: true }), (err: any) => err instanceof HttpError && (err as any).status === 400);
  assert.throws(() => cleanOutcomeMessage("hi", { required: true }), (err: any) => err instanceof HttpError && (err as any).status === 400);
  assert.equal(cleanOutcomeMessage("  Reviewed\nand resolved  ", { required: true }), "Reviewed and resolved");
  assert.equal(cleanOutcomeMessage(undefined, { required: false }), "");
});

test("Stage 2: bounded text cleaning and 24-hour single-edit reply rule", async () => {
  const { canEditSubjectReply, cleanBoundedText, SUBJECT_REPLY_MAX } = await import("../src/utils/reportRules.js");
  assert.throws(() => cleanBoundedText("ab", { min: 3, max: 100 }), (err: any) => err instanceof HttpError && (err as any).status === 400);
  assert.throws(() => cleanBoundedText("x".repeat(SUBJECT_REPLY_MAX + 1), { min: 5, max: SUBJECT_REPLY_MAX }), (err: any) => err instanceof HttpError && (err as any).status === 400);
  assert.equal(cleanBoundedText("  Fixed\n salary  ", { min: 3, max: 100 }), "Fixed salary");

  const now = new Date("2026-02-01T12:00:00Z");
  assert.equal(canEditSubjectReply({ text: "My side", createdAt: new Date("2026-02-01T00:00:00Z"), editCount: 0 }, now), true);
  assert.equal(canEditSubjectReply({ text: "My side", createdAt: new Date("2026-02-01T00:00:00Z"), editCount: 1 }, now), false);
  assert.equal(canEditSubjectReply({ text: "My side", createdAt: new Date("2026-01-31T11:59:00Z"), editCount: 0 }, now), false);
});

test("Stage 3: evidence photo validation, EXIF/metadata stripping, 3-photo limit, safe filenames", async () => {
  const { MAX_EVIDENCE_BYTES, parseEvidenceInput, safeEvidenceFilename, sniffImageType } = await import("../src/services/reportEvidence.js");

  // Minimal valid JPEG with APP1 EXIF segment ("ExifGPS=12.97") + SOS + EOI
  const exifPayload = Buffer.from("Exif\x00\x00GPS=12.97,77.59", "latin1");
  const app1 = Buffer.alloc(4 + exifPayload.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(2 + exifPayload.length, 2);
  exifPayload.copy(app1, 4);
  const jpegWithExif = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    app1,
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xaa, 0xff, 0xd9]),
  ]);
  assert.equal(sniffImageType(jpegWithExif), "image/jpeg");

  // Minimal valid PNG with tEXt metadata chunk
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.from([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 0, 0, 0, 0]);
  const textData = Buffer.from("Location\x00SecretAddress", "latin1");
  const textChunk = Buffer.concat([
    Buffer.from([0, 0, 0, textData.length, 0x74, 0x45, 0x58, 0x74]),
    textData,
    Buffer.from([0, 0, 0, 0]),
  ]);
  const iend = Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  const pngWithText = Buffer.concat([sig, ihdr, textChunk, iend]);
  assert.equal(sniffImageType(pngWithText), "image/png");

  const parsed = parseEvidenceInput([
    { name: "../../evil path/photo.png", dataUrl: `data:image/jpeg;base64,${jpegWithExif.toString("base64")}` },
    { name: "site.png", dataUrl: `data:image/png;base64,${pngWithText.toString("base64")}` },
  ]);
  assert.equal(parsed.length, 2);
  assert.ok(!parsed[0].data.includes(Buffer.from("GPS=12.97")), "EXIF GPS stripped from JPEG");
  assert.ok(!parsed[1].data.includes(Buffer.from("SecretAddress")), "tEXt metadata stripped from PNG");
  assert.match(parsed[0].name, /^[a-zA-Z0-9_-]+-[0-9a-f]{8}\.jpg$/);
  assert.equal(safeEvidenceFilename("../../etc/passwd.exe", "image/webp").endsWith(".webp"), true);

  // Wrong magic bytes (claiming image/jpeg for plain text) is rejected
  const spoofed = `data:image/jpeg;base64,${Buffer.from("<svg><script>alert(1)</script></svg>").toString("base64")}`;
  assert.throws(() => parseEvidenceInput([{ name: "bad.jpg", dataUrl: spoofed }]), (err: any) => err instanceof HttpError && (err as any).status === 400);

  // Non-image data URL rejected
  assert.throws(() => parseEvidenceInput(["data:application/pdf;base64,JVBERi0x"]), (err: any) => err instanceof HttpError && (err as any).status === 400);

  // > 5 MB rejected
  const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.alloc(MAX_EVIDENCE_BYTES + 10)]);
  assert.throws(() => parseEvidenceInput([`data:image/jpeg;base64,${big.toString("base64")}`]), (err: any) => err instanceof HttpError && (err as any).status === 400);

  // 4th photo rejected
  assert.throws(
    () =>
      parseEvidenceInput(
        [
          `data:image/jpeg;base64,${jpegWithExif.toString("base64")}`,
          `data:image/jpeg;base64,${jpegWithExif.toString("base64")}`,
        ],
        { existingCount: 2 },
      ),
    (err: any) => err instanceof HttpError && (err as any).status === 400,
  );
});

test("Stage 4: strike expiry, temporary suspension durations, expired guard check, and ladder suggestion", async () => {
  const { isStrikeActive, strikeExpiresAt, suggestedEnforcementRung, suspendedUntilFor } = await import("../src/utils/reportRules.js");
  const { isAccountBlocked } = await import("../src/utils/accountStatus.js");

  const now = new Date("2026-03-01T00:00:00Z");
  const exp = strikeExpiresAt(now);
  assert.equal(Math.round(((exp as any) - (now as any)) / 86400000), 90);
  assert.equal(isStrikeActive({ expiresAt: new Date("2026-04-01T00:00:00Z") }, now), true);
  assert.equal(isStrikeActive({ expiresAt: new Date("2026-02-01T00:00:00Z") }, now), false);
  assert.equal(isStrikeActive({ expiresAt: new Date("2026-04-01T00:00:00Z"), removedAt: now }, now), false);

  assert.equal(Math.round(((suspendedUntilFor("7d", now) as any) - (now as any)) / 86400000), 7);
  assert.equal(Math.round(((suspendedUntilFor("30d", now) as any) - (now as any)) / 86400000), 30);
  assert.equal(suspendedUntilFor("permanent", now), null);
  assert.throws(() => suspendedUntilFor("999d", now), (err: any) => err instanceof HttpError && (err as any).status === 400);

  // Guard checks suspendedUntil directly: expired temporary suspension is NOT blocked.
  assert.equal(isAccountBlocked({ status: "suspended", suspendedUntil: new Date("2026-04-01T00:00:00Z") }, now), true);
  assert.equal(isAccountBlocked({ status: "suspended", suspendedUntil: new Date("2026-02-01T00:00:00Z") }, now), false);
  assert.equal(isAccountBlocked({ status: "suspended", suspendedUntil: null }, now), true);

  assert.equal(suggestedEnforcementRung({ activeStrikes: 0 }), "warn");
  assert.equal(suggestedEnforcementRung({ activeStrikes: 1, isJob: true, jobSuspended: false }), "suspend_job");
  assert.equal(suggestedEnforcementRung({ activeStrikes: 2, isJob: false }), "suspend_account_7d");
  assert.equal(suggestedEnforcementRung({ activeStrikes: 3 }), "suspend_account_30d");
});

test("Stage 5: serial reporter threshold boundaries (>= 5 reports and > 70% dismissed)", async () => {
  const { evaluateSerialReporter } = await import("../src/utils/reportRules.js");
  assert.equal(evaluateSerialReporter({ total90d: 4, dismissed90d: 4 }).flagged, false);
  assert.equal(evaluateSerialReporter({ total90d: 5, dismissed90d: 3 }).flagged, false);
  assert.equal(evaluateSerialReporter({ total90d: 10, dismissed90d: 7 }).flagged, false);
  assert.equal(evaluateSerialReporter({ total90d: 5, dismissed90d: 4 }).flagged, true);
  assert.equal(evaluateSerialReporter({ total90d: 10, dismissed90d: 8 }).flagged, true);
});
