import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCOUNT_SUSPENDED,
  clearSuspensionNotice,
  isSuspendedError,
  isSuspensionBody,
  noticeFromBody,
  publishSuspension,
  readSuspensionNotice,
  subscribeSuspension,
} from "../src/lib/suspension.ts";

test("only the ACCOUNT_SUSPENDED code counts as a suspension body", () => {
  assert.equal(isSuspensionBody({ code: ACCOUNT_SUSPENDED, message: "x" }), true);
  assert.equal(isSuspensionBody({ code: "FORBIDDEN" }), false);
  assert.equal(isSuspensionBody({ message: "Access denied" }), false);
  assert.equal(isSuspensionBody(null), false);
  assert.equal(isSuspensionBody("ACCOUNT_SUSPENDED"), false);
});

test("notice is built from the server body; bad values are ignored, nothing is invented", () => {
  assert.deepEqual(noticeFromBody({ code: ACCOUNT_SUSPENDED, role: "worker", reason: "  Fake profile  " }), {
    role: "worker",
    reason: "Fake profile",
  });
  assert.deepEqual(noticeFromBody({ code: ACCOUNT_SUSPENDED, role: "admin", reason: 42 }), {
    role: null,
    reason: "",
  });
});

test("publishing keeps the notice, tells listeners whether to log out, and clearing removes it", () => {
  const seen = [];
  const stop = subscribeSuspension((notice, forceLogout) => seen.push([notice, forceLogout]));

  publishSuspension({ role: "employer", reason: "Spam jobs" }, true);
  publishSuspension({ role: "worker", reason: "" }, false);
  assert.deepEqual(seen, [
    [{ role: "employer", reason: "Spam jobs" }, true],
    [{ role: "worker", reason: "" }, false],
  ]);
  assert.deepEqual(readSuspensionNotice(), { role: "worker", reason: "" });

  stop();
  publishSuspension({ role: "worker", reason: "later" }, true);
  assert.equal(seen.length, 2, "unsubscribed listener must not be called");

  clearSuspensionNotice();
  assert.equal(readSuspensionNotice(), null);
});

test("login screens can recognise a suspension error", () => {
  assert.equal(isSuspendedError({ code: ACCOUNT_SUSPENDED, status: 403 }), true);
  assert.equal(isSuspendedError(new Error("x")), false);
  assert.equal(isSuspendedError(undefined), false);
});
