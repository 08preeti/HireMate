import test from "node:test";
import assert from "node:assert/strict";

const { redactSensitive, diffForAudit, isSensitiveKey, snapshot } = await import("../src/utils/auditSanitizer.js");

test("secret-looking keys are redacted at any depth, other fields are kept", () => {
  const out = redactSensitive({
    reason: "Fraud report",
    password: "hunter2",
    newPassword: "hunter3",
    passwordHash: "$2a$12$abcdefghijklmnopqrstuv",
    nested: { accessToken: "abc", refreshToken: "def", csrfToken: "ghi", keep: 1, list: [{ otp: "123456", ok: true }] },
    apiKey: "k",
    authorization: "Bearer x",
    recoveryCodes: ["a", "b"],
    totpSecret: "JBSWY3DP",
  });
  assert.equal(out.reason, "Fraud report");
  assert.equal(out.nested.keep, 1);
  assert.equal(out.nested.list[0].ok, true);
  for (const value of [
    out.password,
    out.newPassword,
    out.passwordHash,
    out.nested.accessToken,
    out.nested.refreshToken,
    out.nested.csrfToken,
    out.nested.list[0].otp,
    out.apiKey,
    out.authorization,
    out.recoveryCodes,
    out.totpSecret,
  ]) {
    assert.equal(value, "[redacted]");
  }
  assert.ok(!JSON.stringify(out).match(/hunter|JBSWY3DP|\$2a\$/));
});

test("secret-looking values are redacted even under an innocent key", () => {
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl";
  const out = redactSensitive({ note: jwt, other: "$2b$10$abcdefghijklmnopqrstuvwxyz", header: "Bearer abc.def", fine: "hello" });
  assert.equal(out.note, "[redacted]");
  assert.equal(out.other, "[redacted]");
  assert.equal(out.header, "[redacted]");
  assert.equal(out.fine, "hello");
});

test("policy settings that only mention a sensitive word are kept", () => {
  assert.equal(isSensitiveKey("passwordMinLength"), false);
  assert.equal(isSensitiveKey("enforceMfaForAdmins"), false);
  assert.equal(isSensitiveKey("maxLoginAttemptsPer15Minutes"), false);
  assert.equal(isSensitiveKey("password"), true);
  assert.deepEqual(redactSensitive({ passwordMinLength: 14 }), { passwordMinLength: 14 });
});

test("output is JSON-safe: dates, ObjectIds, unsafe keys, long strings and depth are handled", () => {
  const oid = { toHexString: () => "64b0c0ffee0000000000abcd" };
  const out = redactSensitive({
    at: new Date("2026-01-02T03:04:05.000Z"),
    id: oid,
    "$bad": 1,
    "a.b": 2,
    long: "x".repeat(5000),
    deep: { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } },
    fn: () => 1,
  });
  assert.equal(out.at, "2026-01-02T03:04:05.000Z");
  assert.equal(out.id, "64b0c0ffee0000000000abcd");
  assert.equal(out._bad, 1);
  assert.equal(out.a_b, 2);
  assert.ok(out.long.length <= 2001);
  assert.equal(JSON.stringify(out.deep).includes("[truncated]"), true);
  assert.equal("fn" in out, false);
  assert.doesNotThrow(() => JSON.stringify(out));
  assert.equal(redactSensitive(undefined), undefined);
  assert.equal(redactSensitive(null), null);
});

test("diffForAudit keeps only changed fields, nested, and ignores bookkeeping keys", () => {
  const before = {
    _id: "1",
    updatedAt: "2026-01-01",
    platform: { name: "HireMate", maintenanceMode: false },
    security: { sessionHours: 168, passwordMinLength: 12 },
    languages: ["English", "Hindi"],
  };
  const after = {
    _id: "1",
    updatedAt: "2026-02-02",
    platform: { name: "HireMate", maintenanceMode: true },
    security: { sessionHours: 24, passwordMinLength: 12 },
    languages: ["English", "Hindi", "Marathi"],
  };
  const { before: b, after: a } = diffForAudit(before, after);
  assert.deepEqual(b, {
    platform: { maintenanceMode: false },
    security: { sessionHours: 168 },
    languages: ["English", "Hindi"],
  });
  assert.deepEqual(a, {
    platform: { maintenanceMode: true },
    security: { sessionHours: 24 },
    languages: ["English", "Hindi", "Marathi"],
  });
});

test("diffForAudit of identical snapshots is empty, and redacts secrets that changed", () => {
  assert.deepEqual(diffForAudit({ a: 1 }, { a: 1 }), { before: {}, after: {} });
  const { before, after } = diffForAudit({ smtp: { password: "old", host: "a" } }, { smtp: { password: "new", host: "b" } });
  assert.deepEqual(before, { smtp: { password: "[redacted]", host: "a" } });
  assert.deepEqual(after, { smtp: { password: "[redacted]", host: "b" } });
});

test("snapshot turns documents into plain comparable JSON", () => {
  const doc = { toObject: () => ({ at: new Date("2026-01-01T00:00:00Z"), n: 1 }) };
  assert.deepEqual(snapshot(doc), { at: "2026-01-01T00:00:00.000Z", n: 1 });
  assert.deepEqual(snapshot(undefined), {});
});
