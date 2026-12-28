import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_APPLICATION_STATUS,
  APPLICATION_STATUS_DB_FILTERS,
  WORK_STATUS_DB_FILTERS,
  adminApplicationStatus,
  adminJobLifecycle,
  adminJobType,
  appliedAt,
  buildDayBuckets,
  deriveWorkStatus,
  paginated,
  parseDateRange,
  parsePagination,
  toCsv,
  workCancelledAt,
  workCompletedAt,
  workStartedAt,
} from "../src/utils/adminPortalUtils.js";
import {
  applicationSummary,
  jobSummary,
  workRecord,
  workerSummary,
} from "../src/services/adminPortalShapers.js";
import { ADMIN_PERMISSIONS } from "../src/constants/adminRoles.js";

// The middleware and validators import the app env module, so configure
// harmless values before loading them. No database connection is made by
// these assertions.
process.env.MONGODB_URI ||= "mongodb://127.0.0.1:27017/hiremate-test";
process.env.JWT_SECRET ||= "test-only-secret-that-is-long-enough-for-unit-tests";
const {
  assertSettingsConfirmation,
  requiresSettingsConfirmation,
  resolveJobModeration,
} = await import("../src/utils/adminPortalGuards.js");
const { validateAdminPassword } = await import("../src/validators/adminAuthValidators.js");
const { requireSuperAdmin } = await import("../src/middleware/adminAuth.js");

describe("Admin portal — legacy application mapping", () => {
  test("every original application status maps to a portal status", () => {
    const expected = {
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
    };
    assert.deepEqual({ ...ADMIN_APPLICATION_STATUS }, expected);
    for (const [original, portal] of Object.entries(expected)) {
      assert.equal(adminApplicationStatus(original), portal);
    }
  });

  test("portal status filters only ever query the matching original statuses", () => {
    assert.deepEqual(APPLICATION_STATUS_DB_FILTERS.pending, ["pending"]);
    assert.deepEqual(APPLICATION_STATUS_DB_FILTERS.shortlisted, ["accepted"]);
    assert.deepEqual(APPLICATION_STATUS_DB_FILTERS.hired, [
      "confirmed",
      "on_the_way",
      "arrived",
      "completed",
    ]);
    assert.deepEqual(APPLICATION_STATUS_DB_FILTERS.rejected, ["declined", "rejected"]);
    assert.deepEqual(APPLICATION_STATUS_DB_FILTERS.withdrawn, ["withdrawn", "cancelled"]);
    assert.deepEqual(WORK_STATUS_DB_FILTERS.active, ["confirmed", "on_the_way", "arrived"]);
    assert.deepEqual(WORK_STATUS_DB_FILTERS.completed, ["completed"]);
    assert.deepEqual(WORK_STATUS_DB_FILTERS.cancelled, ["cancelled"]);
  });

  test("unknown or missing status falls back to pending instead of inventing state", () => {
    assert.equal(adminApplicationStatus(undefined), "pending");
    assert.equal(adminApplicationStatus("legacy_status"), "pending");
  });

  test("work status derives from the original application lifecycle", () => {
    assert.equal(deriveWorkStatus(null), "not_started");
    assert.equal(deriveWorkStatus({ status: "pending" }), "not_started");
    assert.equal(deriveWorkStatus({ status: "accepted" }), "not_started");
    assert.equal(deriveWorkStatus({ status: "confirmed" }), "active");
    assert.equal(deriveWorkStatus({ status: "on_the_way" }), "active");
    assert.equal(deriveWorkStatus({ status: "arrived" }), "active");
    assert.equal(deriveWorkStatus({ status: "completed" }), "completed");
    assert.equal(deriveWorkStatus({ status: "completed", isCompleted: false }), "completed");
    assert.equal(deriveWorkStatus({ status: "arrived", isCompleted: true }), "completed");
    assert.equal(deriveWorkStatus({ status: "cancelled" }), "cancelled");
  });

  test("work timestamps come from stored fields, then the real timeline", () => {
    const at = (iso) => new Date(iso);
    const application = {
      status: "completed",
      createdAt: at("2026-01-01T00:00:00Z"),
      updatedAt: at("2026-01-05T00:00:00Z"),
      timeline: [
        { event: "confirmed", at: at("2026-01-02T00:00:00Z"), by: "employer" },
        { event: "completed", at: at("2026-01-04T00:00:00Z"), by: "employer" },
      ],
    };
    assert.equal(appliedAt(application).toISOString(), "2026-01-01T00:00:00.000Z");
    assert.equal(workStartedAt(application).toISOString(), "2026-01-02T00:00:00.000Z");
    assert.equal(workCompletedAt(application).toISOString(), "2026-01-04T00:00:00.000Z");

    const explicit = {
      appliedAt: at("2026-02-01T00:00:00Z"),
      workStartedAt: at("2026-02-02T00:00:00Z"),
      workCompletedAt: at("2026-02-03T00:00:00Z"),
      timeline: [],
    };
    assert.equal(workStartedAt(explicit).toISOString(), "2026-02-02T00:00:00.000Z");
    assert.equal(workCompletedAt(explicit).toISOString(), "2026-02-03T00:00:00.000Z");

    const cancelled = {
      status: "cancelled",
      updatedAt: at("2026-03-01T00:00:00Z"),
      timeline: [],
    };
    assert.equal(workCancelledAt(cancelled).toISOString(), "2026-03-01T00:00:00.000Z");
  });

  test("legacy records with no timeline still expose safe defaults", () => {
    const legacy = { status: "accepted", createdAt: new Date("2025-12-01T00:00:00Z") };
    assert.equal(deriveWorkStatus(legacy), "not_started");
    assert.equal(workStartedAt(legacy), null);
    assert.equal(workCompletedAt(legacy), null);
    assert.equal(workCancelledAt(legacy), null);
    assert.equal(appliedAt(legacy).toISOString(), "2025-12-01T00:00:00.000Z");
  });
});

describe("Admin portal — job mapping", () => {
  test("original job types map to portal labels", () => {
    assert.equal(adminJobType("one_day"), "daily_wage");
    assert.equal(adminJobType("multi_day"), "daily_wage");
    assert.equal(adminJobType("part_time"), "part_time");
    assert.equal(adminJobType("full_time"), "full_time");
    assert.equal(adminJobType("contract"), "contract");
    assert.equal(adminJobType(undefined), "daily_wage");
  });

  test("lifecycle maps without inventing moderation state", () => {
    assert.equal(adminJobLifecycle("active"), "open");
    assert.equal(adminJobLifecycle("filled"), "filled");
    assert.equal(adminJobLifecycle("closed"), "closed");
    assert.equal(adminJobLifecycle("completed"), "closed");
    assert.equal(adminJobLifecycle(undefined), "open");

    const summary = jobSummary({
      _id: "job1",
      jobTitle: { en: "Painter", hi: "पेंटर" },
      status: "active",
      createdAt: new Date("2026-01-01T00:00:00Z"),
    });
    assert.equal(summary.title, "Painter");
    assert.equal(summary.moderationStatus, "approved");
    assert.equal(summary.lifecycleStatus, "open");
    assert.equal(summary.postedAt.toISOString(), "2026-01-01T00:00:00.000Z");
  });
});

describe("Admin portal — DTO shaping", () => {
  test("worker summary fills legacy defaults", () => {
    const dto = workerSummary({ _id: "w1", name: "Asha", skills: "painting, cleaning" });
    assert.equal(dto.fullName, "Asha");
    assert.deepEqual(dto.skills, ["painting", "cleaning"]);
    assert.equal(dto.status, "active");
    assert.equal(dto.availability, "available");
    assert.equal(dto.suspensionReason, "");
  });

  test("application summary keeps the original status and derives work", () => {
    const dto = applicationSummary({
      _id: "a1",
      status: "completed",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      completedAt: new Date("2026-01-03T00:00:00Z"),
      message: "hello",
      rating: 5,
      review: "great",
    });
    assert.equal(dto.status, "hired");
    assert.equal(dto.originalStatus, "completed");
    assert.equal(dto.workStatus, "completed");
    assert.equal(dto.coverNote, "hello");
    assert.equal(dto.workerRating, 5);
    assert.equal(dto.workerReview, "great");
    assert.equal(dto.worker, null);
    assert.equal(dto.job, null);
  });

  test("work records are always read-only projections", () => {
    const dto = workRecord({ _id: "a2", status: "arrived" });
    assert.equal(dto.workStatus, "active");
    assert.equal(dto.readOnly, true);
  });
});

describe("Admin portal — pagination, dates and CSV", () => {
  test("pagination clamps page and limit", () => {
    assert.deepEqual(parsePagination({ page: "0", limit: "1000" }), { page: 1, limit: 100, skip: 0 });
    assert.deepEqual(parsePagination({ page: "3", limit: "10" }), { page: 3, limit: 10, skip: 20 });
    assert.deepEqual(parsePagination({ page: "junk", limit: "-5" }), { page: 1, limit: 1, skip: 0 });
  });

  test("pagination metadata is honest about the last page", () => {
    assert.deepEqual(paginated(["a"], 21, 3, 10).pagination, {
      page: 3,
      limit: 10,
      total: 21,
      pages: 3,
      hasNext: false,
      hasPrevious: true,
    });
  });

  test("date ranges are inclusive and reject invalid or reversed input", () => {
    const range = parseDateRange("2026-01-01", "2026-01-03");
    assert.equal(range.days, 3);
    assert.equal(parseDateRange("2026-01-03", "2026-01-01").error, "The start date must be before the end date");
    assert.equal(parseDateRange("not-a-date", "2026-01-01").error, "Invalid date range");
    const days = buildDayBuckets(2, new Date("2026-01-03T12:00:00Z"));
    assert.equal(days.length, 2);
  });

  test("CSV escapes commas, quotes and newlines", () => {
    const csv = toCsv([{ name: 'A, "B"', note: "line1\nline2" }], [
      { label: "Name", value: (row) => row.name },
      { label: "Note", value: (row) => row.note },
    ]);
    assert.equal(csv, 'Name,Note\r\n"A, ""B""","line1\nline2"');
  });
});

describe("Admin portal — job moderation and settings guards", () => {
  const statusOf = (fn) => {
    try {
      fn();
      return 200;
    } catch (error) {
      return error.status;
    }
  };

  test("moderation requires a valid action and explicit confirmation", () => {
    assert.equal(statusOf(() => resolveJobModeration({})), 400);
    assert.equal(
      statusOf(() => resolveJobModeration({ action: "delete", confirmation: true })),
      400,
    );
    assert.equal(
      statusOf(() => resolveJobModeration({ action: "approve", confirmation: false })),
      400,
    );
    assert.equal(
      statusOf(() =>
        resolveJobModeration({ action: "approve", confirmation: true, previousModerationStatus: "pending" }),
      ),
      200,
    );
  });

  test("rejection and suspension need a real reason, approval does not", () => {
    assert.equal(
      statusOf(() => resolveJobModeration({ action: "reject", confirmation: true, reason: "bad" })),
      400,
    );
    assert.equal(
      statusOf(() =>
        resolveJobModeration({
          action: "reject",
          confirmation: true,
          reason: "Spam listing",
          previousModerationStatus: "pending",
        }),
      ),
      200,
    );
    const approve = resolveJobModeration({
      action: "approve",
      confirmation: true,
      reason: "",
      previousModerationStatus: "pending",
    });
    assert.equal(approve.moderationStatus, "approved");
    assert.equal(approve.reason, "");
  });

  test("moderation only changes moderation status, never job lifecycle", () => {
    const result = resolveJobModeration({
      action: "suspend",
      confirmation: true,
      reason: "Reported by three workers",
      previousModerationStatus: "approved",
    });
    assert.deepEqual(Object.keys(result).sort(), ["moderationStatus", "reason"]);
    assert.equal(result.moderationStatus, "suspended");
    assert.equal(
      statusOf(() =>
        resolveJobModeration({
          action: "approve",
          confirmation: true,
          previousModerationStatus: "approved",
        }),
      ),
      409,
    );
  });

  test("only sensitive setting changes demand CONFIRM", () => {
    assert.equal(requiresSettingsConfirmation({}), false);
    assert.equal(
      requiresSettingsConfirmation({
        platform: { name: "HireMate", maintenanceMode: false },
        notifications: { emailEnabled: true },
      }),
      false,
    );
    assert.equal(requiresSettingsConfirmation({ security: {} }), true);
    assert.equal(requiresSettingsConfirmation({ platform: { maintenanceMode: true } }), true);
    assert.equal(requiresSettingsConfirmation({ jarvis: { allowConversationReview: true } }), true);

    assert.equal(statusOf(() => assertSettingsConfirmation({ platform: { name: "HireMate" } })), 200);
    assert.equal(statusOf(() => assertSettingsConfirmation({ security: {} })), 400);
    assert.equal(
      statusOf(() => assertSettingsConfirmation({ security: {}, confirmation: "CONFIRM" })),
      200,
    );
  });

  test("portal security settings raise the password policy for admins", () => {
    const strong = "Corr3ct-Horse-Battery!";
    assert.doesNotThrow(() => validateAdminPassword(strong, { email: "admin@hiremate.app" }));
    assert.equal(
      statusOf(() => validateAdminPassword(strong, { minLength: strong.length + 1 })),
      400,
    );
    assert.equal(
      statusOf(() => validateAdminPassword("short1!A", { minLength: 12 })),
      400,
    );
    assert.equal(
      statusOf(() => validateAdminPassword(strong, { email: "corr3ct@hiremate.app" })),
      400,
    );
  });
});

describe("Admin portal — server-side authorization", () => {
  const makeRes = () => {
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    return res;
  };

  test("a Staff Admin cannot manage admins even with admins.manage granted", () => {
    const res = makeRes();
    let nextCalled = false;
    requireSuperAdmin(
      {
        admin: {
          accountType: "staff_admin",
          permissions: [ADMIN_PERMISSIONS.ADMINS_MANAGE],
        },
      },
      res,
      () => {
        nextCalled = true;
      },
    );
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
  });

  test("only the Super Admin account passes the admins guard", () => {
    const res = makeRes();
    let nextCalled = false;
    requireSuperAdmin({ admin: { accountType: "super_admin" } }, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(res.statusCode, 200);
  });

  test("unauthenticated requests are rejected with 401", () => {
    const res = makeRes();
    requireSuperAdmin({}, res, () => {});
    assert.equal(res.statusCode, 401);
  });
});
