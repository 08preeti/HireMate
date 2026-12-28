import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanRejectionReason,
  effectiveEmployerStatus,
  jobPostingBlock,
} from "../src/utils/employerApproval.js";

test("a missing or unknown status counts as active (no migration needed)", () => {
  assert.equal(effectiveEmployerStatus({}), "active");
  assert.equal(effectiveEmployerStatus({ status: undefined }), "active");
  assert.equal(effectiveEmployerStatus({ status: "weird" }), "active");
  assert.equal(effectiveEmployerStatus(null), "active");
  assert.equal(effectiveEmployerStatus({ status: "pending" }), "pending");
  assert.equal(jobPostingBlock({}), null);
  assert.equal(jobPostingBlock({ status: "active" }), null);
});

test("pending and rejected employers are blocked with a clear message", () => {
  const pending = jobPostingBlock({ status: "pending" });
  assert.equal(pending.status, "pending");
  assert.match(pending.message, /waiting for admin approval/i);

  const rejected = jobPostingBlock({ status: "rejected", rejectionReason: "GST number does not match" });
  assert.equal(rejected.status, "rejected");
  assert.match(rejected.message, /not approved: GST number does not match/);
});

test("a rejection reason is required", () => {
  for (const bad of [undefined, null, "", "   ", "no", 42])
    assert.throws(() => cleanRejectionReason(bad), (e: any) => e.status === 400);
  assert.throws(() => cleanRejectionReason("x".repeat(501)), (e: any) => e.status === 400);
  assert.equal(cleanRejectionReason("  Fake   company  "), "Fake company");
});
