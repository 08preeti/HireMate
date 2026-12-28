import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import express from "express";

process.env.MONGODB_URI ||= "mongodb://localhost/unused";
process.env.JWT_SECRET = "worker-employer-secret-for-tests-0123456789";
process.env.ADMIN_JWT_SECRET = "admin-only-secret-for-tests-abcdefghijklmnopqrstuv";
process.env.ADMIN_MFA_ENCRYPTION_KEY = "unit-test-mfa-key";
process.env.ADMIN_BCRYPT_COST = "4";

const crypto = await import("../src/utils/adminCrypto.js");
const tokens = await import("../src/utils/adminToken.js");
const v = await import("../src/validators/adminAuthValidators.js");
const roles = await import("../src/constants/adminRoles.js");
const { env } = await import("../src/config/env.js");
const { signWorkerToken, signEmployerToken } = await import("../src/utils/token.js");
const { adminRequestGuard, assertAdminCsrf, parseCookies } = await import(
  "../src/middleware/adminAuth.js"
);
const { createAdminLimiter } = await import("../src/middleware/adminRateLimiter.js");

const status = (code) => (err) => err?.status === code;
const fakeRes = () => {
  const r: any = { code: 200, body: undefined };
  r.status = (c) => ((r.code = c), r);
  r.json = (b) => ((r.body = b), r);
  return r;
};

// ── TOTP / crypto ────────────────────────────────────────────────────────────
test("TOTP matches the RFC 6238 SHA-1 test vectors", () => {
  const secret = crypto.base32Encode(Buffer.from("12345678901234567890"));
  assert.equal(crypto.totpAt(secret, 1), "287082"); // T = 59s
  assert.equal(crypto.totpAt(secret, Math.floor(1111111109 / 30)), "081804");
  assert.equal(crypto.totpAt(secret, Math.floor(2000000000 / 30)), "279037");
});

test("TOTP accepts ±1 step, rejects far-off codes, and never accepts a replay", () => {
  const secret = crypto.generateTotpSecret();
  const now = 1_700_000_000_000;
  const step = crypto.totpStep(now);
  const code = crypto.totpAt(secret, step);
  assert.equal(crypto.verifyTotp(secret, code, { now }), step);
  assert.equal(crypto.verifyTotp(secret, crypto.totpAt(secret, step + 1), { now }), step + 1);
  assert.equal(crypto.verifyTotp(secret, crypto.totpAt(secret, step + 3), { now }), null);
  assert.equal(crypto.verifyTotp(secret, code, { now, lastUsedStep: step }), null, "replay blocked");
  assert.equal(crypto.verifyTotp(secret, "12345", { now }), null);
  assert.equal(crypto.verifyTotp(secret, 123456, { now }), null);
});

test("TOTP secrets are encrypted at rest and tampering is detected", () => {
  const secret = crypto.generateTotpSecret();
  const enc = crypto.encryptSecret(secret);
  assert.ok(!enc.includes(secret));
  assert.equal(crypto.decryptSecret(enc), secret);
  const [ver, iv, tag, ct] = enc.split(".");
  const flipped = Buffer.from(ct, "base64url");
  flipped[0] ^= 0xff;
  assert.throws(() => crypto.decryptSecret([ver, iv, tag, flipped.toString("base64url")].join(".")));
  assert.throws(() => crypto.decryptSecret("garbage"));
});

test("recovery codes: right shape, unique, normalised for comparison", () => {
  const codes = crypto.generateRecoveryCodes();
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const c of codes) assert.match(c, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
  assert.equal(crypto.normalizeRecoveryCode(codes[0].toLowerCase()), codes[0].replace("-", ""));
});

test("CSRF and refresh secrets are compared in constant time on hashes", () => {
  const t = crypto.randomToken();
  assert.ok(crypto.safeEqualHex(crypto.sha256(t), crypto.sha256(t)));
  assert.ok(!crypto.safeEqualHex(crypto.sha256(t), crypto.sha256(t + "x")));
  assert.ok(!crypto.safeEqualHex("", ""));
  assert.ok(!crypto.safeEqualHex(undefined, "ab"));
});

// ── tokens: Admin vs Worker / Employer isolation ─────────────────────────────
test("admin access tokens round-trip", () => {
  const token = tokens.signAdminAccessToken({ adminId: "a1", sessionId: "s1", tokenVersion: 3 });
  assert.deepEqual(tokens.verifyAdminAccessToken(token), {
    adminId: "a1",
    sessionId: "s1",
    tokenVersion: 3,
  });
});

test("Worker and Employer tokens are rejected as Admin tokens", () => {
  const worker = signWorkerToken({ _id: "507f1f77bcf86cd799439011", phone: "9876543210" });
  const employer = signEmployerToken({ _id: "507f1f77bcf86cd799439012" });
  assert.throws(() => tokens.verifyAdminAccessToken(worker), status(401));
  assert.throws(() => tokens.verifyAdminAccessToken(employer), status(401));
});

test("admin tokens with wrong secret / issuer / audience / algorithm / expiry are rejected", () => {
  const claims = { use: "admin_access", sid: "s1", tv: 0 };
  const ok = { subject: "a1", issuer: env.admin.jwtIssuer, audience: env.admin.jwtAudience };
  const bad = [
    jwt.sign(claims, "x".repeat(40), ok),
    jwt.sign(claims, env.admin.jwtSecret, { ...ok, issuer: "someone-else" }),
    jwt.sign(claims, env.admin.jwtSecret, { ...ok, audience: "someone-else" }),
    jwt.sign(claims, env.admin.jwtSecret, { ...ok, expiresIn: -10 }),
    jwt.sign(claims, env.admin.jwtSecret, { ...ok, algorithm: "HS512" }),
    jwt.sign({ ...claims, use: "other" }, env.admin.jwtSecret, ok),
    jwt.sign({ use: "admin_access" }, env.admin.jwtSecret, ok), // no sid
  ];
  for (const t of bad) assert.throws(() => tokens.verifyAdminAccessToken(t), status(401));
});

test("an MFA challenge can never be used as an access token (and vice versa)", () => {
  const challenge = tokens.signMfaChallenge({ adminId: "a1", tokenVersion: 0, purpose: "verify" });
  assert.throws(() => tokens.verifyAdminAccessToken(challenge), status(401));
  assert.deepEqual(tokens.verifyMfaChallenge(challenge, "verify"), { adminId: "a1", tokenVersion: 0 });
  assert.throws(() => tokens.verifyMfaChallenge(challenge, "setup"), status(401));
  const access = tokens.signAdminAccessToken({ adminId: "a1", sessionId: "s1", tokenVersion: 0 });
  assert.throws(() => tokens.verifyMfaChallenge(access, "verify"), status(401));
});

test("admin and worker/employer secrets are configured separately", () => {
  assert.equal(env.admin.enabled, true);
  assert.notEqual(env.admin.jwtSecret, env.jwtSecret);
});

// ── validators ───────────────────────────────────────────────────────────────
test("login / MFA validators reject operator objects and bad shapes", () => {
  for (const email of [{ $ne: null }, ["a@b.co"], 1, "not-an-email", "x".repeat(300) + "@a.co"])
    assert.throws(() => v.validateAdminLogin({ email, password: "pw" }), status(400));
  assert.throws(() => v.validateAdminLogin({ email: "a@b.co", password: { $ne: "" } }), status(400));
  assert.throws(() => v.validateAdminLogin({}), status(400));
  assert.doesNotThrow(() => v.validateAdminLogin({ email: "a@b.co", password: "pw" }));

  const challengeToken = "x".repeat(40);
  assert.throws(() => v.validateMfaVerify({ challengeToken }), status(400));
  assert.throws(() => v.validateMfaVerify({ challengeToken, code: "123456", recoveryCode: "AAAAA-BBBBB" }), status(400));
  assert.throws(() => v.validateMfaVerify({ challengeToken, code: { $ne: "" } }), status(400));
  assert.throws(() => v.validateMfaVerify({ challengeToken, code: "12345" }), status(400));
  assert.throws(() => v.validateMfaVerify({ challengeToken, recoveryCode: "short" }), status(400));
  assert.doesNotThrow(() => v.validateMfaVerify({ challengeToken, code: "123456" }));
  assert.doesNotThrow(() => v.validateMfaVerify({ challengeToken, recoveryCode: "ABCDE-FGHJK" }));
});

test("admin password policy", () => {
  const email = "owner@example.com";
  for (const pw of ["short1!A", "alllowercase123!", "ALLUPPERCASE123!", "NoDigitsHere!!!!", "NoSymbols123456", "Contains-owner-9Z!x", "A1!" + "a".repeat(80)])
    assert.throws(() => v.validateAdminPassword(pw, { email }), status(400), pw);
  assert.doesNotThrow(() => v.validateAdminPassword("Corr3ct-Horse-Battery!", { email }));
});

// ── permissions ──────────────────────────────────────────────────────────────
test("Super Admin has every permission; Staff Admin only what is granted and only while active", () => {
  const sup = { accountType: "super_admin", status: "active", permissions: [] };
  const staff = { accountType: "staff_admin", status: "active", permissions: ["dashboard.view"] };
  assert.ok(roles.hasAdminPermission(sup, "admins.manage"));
  assert.ok(roles.hasAdminPermission(staff, "dashboard.view"));
  assert.ok(!roles.hasAdminPermission(staff, "admins.manage"));
  assert.ok(!roles.hasAdminPermission({ ...staff, status: "disabled" }, "dashboard.view"));
  assert.ok(!roles.hasAdminPermission({ ...sup, status: "disabled" }, "dashboard.view"));
  assert.ok(!roles.hasAdminPermission(null, "dashboard.view"));
});

// ── CSRF / request guard ─────────────────────────────────────────────────────
const reqWith = (method, headers = {}) => ({
  method,
  get: (h) => headers[h.toLowerCase()],
});

test("adminRequestGuard: unsafe requests need an allowed Origin and X-Requested-With", () => {
  const run = (req) => {
    const res = fakeRes();
    let nexted = false;
    adminRequestGuard(req, res, () => (nexted = true));
    return { res, nexted };
  };
  assert.ok(run(reqWith("GET")).nexted);
  assert.ok(run(reqWith("POST", { "x-requested-with": "hiremate-admin" })).nexted);
  assert.ok(run(reqWith("POST", { "x-requested-with": "hiremate-admin", origin: env.corsOrigins[0] })).nexted);
  assert.equal(run(reqWith("POST", {})).res.code, 403);
  assert.equal(run(reqWith("POST", { "x-requested-with": "XMLHttpRequest" })).res.code, 403);
  assert.equal(run(reqWith("POST", { "x-requested-with": "hiremate-admin", origin: "https://evil.example" })).res.code, 403);
});

test("assertAdminCsrf compares the header against the session's stored hash", () => {
  const csrf = crypto.randomToken();
  const session = { csrfHash: crypto.sha256(csrf) };
  assert.doesNotThrow(() => assertAdminCsrf(reqWith("POST", { "x-csrf-token": csrf }), session));
  assert.throws(() => assertAdminCsrf(reqWith("POST", {}), session), status(403));
  assert.throws(() => assertAdminCsrf(reqWith("POST", { "x-csrf-token": "nope" }), session), status(403));
  assert.throws(() => assertAdminCsrf(reqWith("POST", { "x-csrf-token": csrf }), {}), status(403));
});

test("cookie parser", () => {
  assert.deepEqual(parseCookies("a=1; hm_admin_at=abc.def; b=%20x"), { a: "1", hm_admin_at: "abc.def", b: "x" });
  assert.deepEqual(parseCookies(undefined), {});
});

// ── rate limiting ────────────────────────────────────────────────────────────
test("admin limiter throttles repeated FAILED attempts but not successful ones", async () => {
  const app = express();
  app.use(createAdminLimiter({ max: 3, message: "slow down" }));
  app.get("/ok", (req, res) => res.json({ ok: true }));
  app.get("/fail", (req, res) => res.status(401).json({ message: "no" }));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    for (let i = 0; i < 6; i += 1) assert.equal((await fetch(`${base}/ok`)).status, 200);
    const codes = [];
    for (let i = 0; i < 5; i += 1) codes.push((await fetch(`${base}/fail`)).status);
    assert.deepEqual(codes, [401, 401, 401, 429, 429]);
  } finally {
    server.close();
  }
});
