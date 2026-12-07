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
