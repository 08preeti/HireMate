import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { csvSafeText, toCsv } from "../src/utils/adminPortalUtils.js";
import { BULK_MAX_ITEMS, validateBulkRequest } from "../src/utils/adminBulkGuards.js";
import { BADGE_PERMISSIONS, badgeKeysFor } from "../src/utils/adminBadgePermissions.js";
import {
  APPEAL_COOLDOWN_HOURS,
  appealEligibility,
} from "../src/utils/appealRules.js";
import { ADMIN_PERMISSIONS, ALL_ADMIN_PERMISSIONS } from "../src/constants/adminRoles.js";

const staff = (...permissions) => ({ accountType: "staff_admin", status: "active", permissions });
const superAdmin = { accountType: "super_admin", status: "active", permissions: [] };
const id = (n) => String(n).padStart(24, "a");

describe("Part 8 - badge counts are permission-aware", () => {
  test("Super Admin sees every badge", () => {
    assert.deepEqual(badgeKeysFor(superAdmin).sort(), ["employers", "jobs", "reports"]);
  });

  test("a staff admin sees only the badges for screens they can open", () => {
    assert.deepEqual(badgeKeysFor(staff(ADMIN_PERMISSIONS.JOBS_VIEW)), ["jobs"]);
    assert.deepEqual(badgeKeysFor(staff(ADMIN_PERMISSIONS.REPORTS_MANAGE)), ["reports"]);
    assert.deepEqual(badgeKeysFor(staff(ADMIN_PERMISSIONS.USERS_VIEW)), ["employers"]);
    assert.deepEqual(badgeKeysFor(staff(ADMIN_PERMISSIONS.DASHBOARD_VIEW)), []);
  });

  test("manage / export permissions alone do not reveal a count (the view permission is what opens the screen)", () => {
    assert.deepEqual(badgeKeysFor(staff(ADMIN_PERMISSIONS.USERS_MANAGE, ADMIN_PERMISSIONS.USERS_EXPORT)), []);
    assert.deepEqual(badgeKeysFor(staff(ADMIN_PERMISSIONS.JOBS_MANAGE)), []);
  });

  test("a disabled admin sees nothing, even a Super Admin record", () => {
    assert.deepEqual(badgeKeysFor({ ...superAdmin, status: "disabled" }), []);
    assert.deepEqual(badgeKeysFor({ ...staff(ADMIN_PERMISSIONS.JOBS_VIEW), status: "disabled" }), []);
  });

  test("every badge maps to a real permission", () => {
    for (const permission of Object.values(BADGE_PERMISSIONS)) assert.ok(ALL_ADMIN_PERMISSIONS.includes(permission));
  });

  test("export permissions are part of the catalogue", () => {
    assert.ok(ALL_ADMIN_PERMISSIONS.includes("users.export"));
    assert.ok(ALL_ADMIN_PERMISSIONS.includes("jobs.export"));
  });
});

describe("Part 8 - CSV export escaping and injection safety", () => {
  test("formula-looking text is neutralised with a leading apostrophe", () => {
    for (const evil of ["=1+1", "+cmd|' /C calc'!A0", "-2+3", "@SUM(A1)", '=HYPERLINK("http://x","y")', "\tTAB", "\rCR", "  =SPACED"]) {
      assert.ok(csvSafeText(evil).startsWith("'"), `not neutralised: ${JSON.stringify(evil)}`);
    }
  });

  test("ordinary text, numbers, booleans, dates and empty values are untouched", () => {
    assert.equal(csvSafeText("Asha Patil"), "Asha Patil");
    assert.equal(csvSafeText("a=b"), "a=b"); // only a LEADING formula character is dangerous
    assert.equal(csvSafeText(-5), "-5"); // a real negative number is not text
    assert.equal(csvSafeText(0), "0");
    assert.equal(csvSafeText(true), "true");
    assert.equal(csvSafeText(null), "");
    assert.equal(csvSafeText(undefined), "");
    assert.equal(csvSafeText(new Date("2026-01-02T03:04:05Z")), "2026-01-02T03:04:05.000Z");
  });

  test("phone numbers that start with + stay readable, but a + formula does not", () => {
    assert.equal(csvSafeText("+91 98765 43210"), "+91 98765 43210");
    assert.equal(csvSafeText("+1 (555) 010-9999"), "+1 (555) 010-9999");
    assert.ok(csvSafeText("+1+cmd").startsWith("'"));
    assert.ok(csvSafeText("+91 98765; =cmd").startsWith("'"));
  });

  test("commas, quotes and line breaks are still quoted correctly (after neutralising)", () => {
    const csv = toCsv(
      [{ name: '=A, "B"', note: "line1\nline2", ok: "fine" }],
      [
        { label: "Name", value: (r) => r.name },
        { label: "Note", value: (r) => r.note },
        { label: "Ok", value: (r) => r.ok },
      ],
    );
    assert.equal(csv, `Name,Note,Ok\r\n"'=A, ""B""","line1\nline2",fine`);
  });

  test("header cells and every data cell go through the same protection", () => {
    const csv = toCsv([{ v: "=evil()" }], [{ label: "=Header", value: (r) => r.v }]);
    assert.equal(csv, "'=Header\r\n'=evil()");
  });
});

describe("Part 8 - bulk request validation", () => {
  const ok = (over = {}) => ({ action: "suspend", ids: [id(1), id(2)], reason: "Repeated no-shows", confirmation: true, ...over });
  const status = (fn) => {
    try {
      fn();
      return 200;
    } catch (err) {
      return err.status;
    }
  };

  test("a valid request is cleaned and de-duplicated", () => {
    const out = validateBulkRequest("workers", ok({ ids: [id(1), id(1), id(2).toUpperCase()] }));
    assert.deepEqual(out.ids, [id(1), id(2)]);
    assert.equal(out.action, "suspend");
    assert.equal(out.reason, "Repeated no-shows");
  });

  test("confirmation must be exactly true", () => {
    assert.equal(status(() => validateBulkRequest("workers", ok({ confirmation: undefined }))), 400);
    assert.equal(status(() => validateBulkRequest("workers", ok({ confirmation: "true" }))), 400);
    assert.equal(status(() => validateBulkRequest("workers", ok({ confirmation: 1 }))), 400);
  });

  test("suspend needs a reason of 5+ characters; approve does not", () => {
    assert.equal(status(() => validateBulkRequest("workers", ok({ reason: "no" }))), 400);
    assert.equal(status(() => validateBulkRequest("workers", ok({ reason: undefined }))), 400);
    assert.equal(status(() => validateBulkRequest("jobs", ok({ action: "approve", reason: "" }))), 200);
  });

  test("actions are limited per entity (workers have no approve)", () => {
    assert.equal(status(() => validateBulkRequest("workers", ok({ action: "approve" }))), 400);
    assert.equal(status(() => validateBulkRequest("employers", ok({ action: "approve" }))), 200);
    assert.equal(status(() => validateBulkRequest("jobs", ok({ action: "approve" }))), 200);
    assert.equal(status(() => validateBulkRequest("jobs", ok({ action: "delete" }))), 400);
    assert.equal(status(() => validateBulkRequest("workers", ok({ action: undefined }))), 400);
  });

  test("unknown entity is a 404", () => {
    assert.equal(status(() => validateBulkRequest("admins", ok())), 404);
    assert.equal(status(() => validateBulkRequest("__proto__", ok())), 404);
  });

  test("ids must be a non-empty list of valid ids, capped", () => {
    assert.equal(status(() => validateBulkRequest("workers", ok({ ids: [] }))), 400);
    assert.equal(status(() => validateBulkRequest("workers", ok({ ids: "abc" }))), 400);
    assert.equal(status(() => validateBulkRequest("workers", ok({ ids: ["not-an-id"] }))), 400);
    assert.equal(status(() => validateBulkRequest("workers", ok({ ids: [{ $ne: null }] }))), 400);
    const many = Array.from({ length: BULK_MAX_ITEMS + 1 }, (_, i) => id(i + 1));
    assert.equal(status(() => validateBulkRequest("workers", ok({ ids: many }))), 400);
    assert.equal(status(() => validateBulkRequest("workers", ok({ ids: many.slice(0, BULK_MAX_ITEMS) }))), 200);
  });
});

describe("Part 8 - appeal eligibility", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");

  test("only a suspended account can appeal", () => {
    assert.deepEqual(appealEligibility(({ suspended: false, now } as any)), { canAppeal: false, reason: "not_suspended" });
    assert.deepEqual(appealEligibility(({ suspended: true, now } as any)), { canAppeal: true, reason: null });
  });

  test("one pending appeal at a time", () => {
    assert.equal(appealEligibility(({ suspended: true, pending: true, now } as any)).reason, "pending");
  });

  test("a denied appeal starts a cooldown, which ends after the configured hours", () => {
    const denied = new Date(now - 2 * 3600_000);
    const blocked = appealEligibility(({ suspended: true, lastDeniedAt: denied, now } as any));
    assert.equal(blocked.canAppeal, false);
    assert.equal(blocked.reason, "cooldown");
    assert.equal(blocked.retryAt.getTime(), denied.getTime() + APPEAL_COOLDOWN_HOURS * 3600_000);

    const old = new Date(now - (APPEAL_COOLDOWN_HOURS + 1) * 3600_000);
    assert.equal(appealEligibility(({ suspended: true, lastDeniedAt: old, now } as any)).canAppeal, true);
  });
});
