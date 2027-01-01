// Needs a disposable MongoDB:  MONGO_TEST_URI=mongodb://127.0.0.1:27017/hiremate-admin-test npm test
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

const URI = process.env.MONGO_TEST_URI;
const skip = URI ? false : "set MONGO_TEST_URI to a disposable MongoDB database to run these tests";

process.env.MONGODB_URI ||= URI || "mongodb://localhost/unused";
process.env.JWT_SECRET = "worker-employer-secret-for-tests-0123456789";
process.env.ADMIN_JWT_SECRET = "admin-only-secret-for-tests-abcdefghijklmnopqrstuv";
process.env.ADMIN_MFA_ENCRYPTION_KEY = "integration-test-mfa-key";
process.env.ADMIN_BCRYPT_COST = "4";
process.env.ADMIN_LOGIN_RATE_LIMIT_MAX = "1000";
process.env.ADMIN_MFA_RATE_LIMIT_MAX = "1000";

const PASSWORD = "Corr3ct-Horse-Battery!";
let mongoose, server, base;
let M; // models / services / helpers

before(async () => {
  if (!URI) return;
  ({ default: mongoose } = await import("mongoose"));
  await mongoose.connect(URI);
  const [{ default: app }, Admin, AdminSession, Activity, prov, crypto, tokens, workerTok, env] =
    await Promise.all([
      import("../src/app.js"),
      import("../src/models/Admin.js"),
      import("../src/models/AdminSession.js"),
      import("../src/models/AdminLoginActivity.js"),
      import("../src/services/adminProvisioningService.js"),
      import("../src/utils/adminCrypto.js"),
      import("../src/utils/adminToken.js"),
      import("../src/utils/token.js"),
      import("../src/config/env.js"),
    ]);
  M = {
    Admin: Admin.default,
    AdminSession: AdminSession.default,
    Activity: Activity.default,
    ...prov,
    ...crypto,
    ...tokens,
    ...workerTok,
    env: env.env,
  };
  await Promise.all([M.Admin.init(), M.AdminSession.init(), M.Activity.init()]);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (!URI) return;
  server?.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  if (!URI) return;
  await Promise.all([M.Admin.deleteMany({}), M.AdminSession.deleteMany({}), M.Activity.deleteMany({})]);
});

// ── tiny HTTP client with a cookie jar + CSRF handling (a "browser") ─────────
function browser() {
  const jar = new Map();
  const b: any = { jar, csrf: null };
  b.call = async (method, path, { body, headers = {}, origin = "http://localhost:3000", xrw = true, sendCsrf = true }: any = {}) => {
    const h: any = { "Content-Type": "application/json", ...headers };
    if (origin) h.Origin = origin;
    if (xrw && method !== "GET") h["X-Requested-With"] = "hiremate-admin";
    if (sendCsrf && b.csrf && method !== "GET") h["X-CSRF-Token"] = b.csrf;
    if (jar.size) h.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      const k = pair.slice(0, i);
      const v = pair.slice(i + 1);
      if (!v || /expires=thu, 01 jan 1970/i.test(c)) jar.delete(k);
      else jar.set(k, v);
    }
    const data: any = await res.json().catch(() => ({}));
    if (data.csrfToken) b.csrf = data.csrfToken;
    return { status: res.status, data, headers: res.headers };
  };
  return b;
}

const api = (p) => `/api/admin/auth${p}`;

async function makeSuper(extra: any = {}) {
  await M.provisionSuperAdmin({ name: "Owner", email: "owner@example.com", password: PASSWORD, ...extra });
  return M.Admin.findOne({ email: (extra.email || "owner@example.com").toLowerCase() }).select("+mfa.secretEnc");
}

/** Full first-time sign-in: password → MFA enrolment → session. Returns the browser + secrets. */
async function enrolAndSignIn(b: any = browser(), email = "owner@example.com") {
  const login = await b.call("POST", api("/login"), { body: { email, password: PASSWORD } });
  assert.equal(login.data.stage, "mfa_setup_required");
  const challengeToken = login.data.challengeToken;
  const begin = await b.call("POST", api("/mfa/setup/begin"), { body: { challengeToken } });
  assert.equal(begin.status, 200);
  const secret = begin.data.secret;
  const confirm = await b.call("POST", api("/mfa/setup/confirm"), {
    body: { challengeToken, code: M.totpAt(secret, M.totpStep()) },
  });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.data));
  return { b, secret, recoveryCodes: confirm.data.recoveryCodes, admin: confirm.data.admin };
}

/** Sign in again as an admin who already has MFA. */
async function signInWithMfa(secret, b: any = browser(), email = "owner@example.com") {
  await M.Admin.updateOne({ email }, { $set: { "mfa.lastUsedStep": 0 } }); // fresh TOTP step for the test
  const login = await b.call("POST", api("/login"), { body: { email, password: PASSWORD } });
  assert.equal(login.data.stage, "mfa_required");
  const res = await b.call("POST", api("/mfa/verify"), {
    body: { challengeToken: login.data.challengeToken, code: M.totpAt(secret, M.totpStep()) },
  });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return b;
}

test("MFA setup reuses the pending secret, so retries never invalidate the scanned entry", { skip }, async () => {
  await makeSuper();
  const b: any = browser();
  const login = await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
  const challengeToken = login.data.challengeToken;
  const first = await b.call("POST", api("/mfa/setup/begin"), { body: { challengeToken } });
  const second = await b.call("POST", api("/mfa/setup/begin"), { body: { challengeToken } });
  assert.equal(first.data.secret, second.data.secret);
  const relogin = await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
  const third = await b.call("POST", api("/mfa/setup/begin"), { body: { challengeToken: relogin.data.challengeToken } });
  assert.equal(first.data.secret, third.data.secret);
  const confirm = await b.call("POST", api("/mfa/setup/confirm"), {
    body: { challengeToken: relogin.data.challengeToken, code: M.totpAt(first.data.secret, M.totpStep()) },
  });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.data));
});

// ── exactly one Super Admin ──────────────────────────────────────────────────
test("the database enforces a unique partial index for the Super Admin", { skip }, async () => {
  const idx = (await M.Admin.collection.indexes()).find((i) => i.name === "one_super_admin_only");
  assert.ok(idx?.unique);
  assert.deepEqual(idx.partialFilterExpression, { accountType: "super_admin" });
});

test("only one Super Admin can ever be provisioned — including under a race", { skip }, async () => {
  const attempts = await Promise.allSettled(
    Array.from({ length: 6 }, (_, i) =>
      M.provisionSuperAdmin({ name: "Owner", email: `owner${i}@example.com`, password: PASSWORD }),
    ),
  );
  assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
  for (const a of attempts.filter((x) => x.status === "rejected")) assert.equal(a.reason.status, 409);
  assert.equal(await M.Admin.countDocuments({ accountType: "super_admin" }), 1);

  await assert.rejects(
    M.provisionSuperAdmin({ name: "Second", email: "second@example.com", password: PASSWORD }),
    (e: any) => e.status === 409,
  );
});

test("a Staff Admin can be created, but can never be turned into a second Super Admin", { skip }, async () => {
  await makeSuper();
  const staff = await M.Admin.create({ name: "Staff", email: "staff@example.com", passwordHash: "x", accountType: "staff_admin" });
  await assert.rejects(
    M.Admin.collection.updateOne({ _id: staff._id }, { $set: { accountType: "super_admin" } }),
    (e: any) => e.code === 11000,
  );
  await M.Admin.updateOne({ _id: staff._id }, { $set: { accountType: "super_admin" } }); // immutable → ignored by Mongoose
  assert.equal((await M.Admin.findById(staff._id)).accountType, "staff_admin");
});

test("provisioning rejects weak passwords and stores only a hash", { skip }, async () => {
  await assert.rejects(M.provisionSuperAdmin({ name: "Owner", email: "o@example.com", password: "weak" }), (e: any) => e.status === 400);
  const a = await makeSuper();
  const raw = await M.Admin.collection.findOne({ _id: a._id });
  assert.ok(raw.passwordHash.startsWith("$argon2id$"));
  assert.ok(!JSON.stringify(raw).includes(PASSWORD));
});

// ── sign-in, MFA, recovery codes ─────────────────────────────────────────────
test("invalid credentials give one generic error (wrong password, unknown email)", { skip }, async () => {
  await makeSuper();
  const b: any = browser();
  const wrong = await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: "Wrong-Password-1!" } });
  const unknown = await b.call("POST", api("/login"), { body: { email: "nobody@example.com", password: PASSWORD } });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.data.message, unknown.data.message);
  assert.equal(b.jar.size, 0);
  const bad = await b.call("POST", api("/login"), { body: { email: { $ne: null }, password: { $ne: null } } });
  assert.equal(bad.status, 400);
});

test("Super Admin must enrol MFA: no session until a valid first code", { skip }, async () => {
  await makeSuper();
  const b: any = browser();
  const login = await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
  assert.equal(login.data.stage, "mfa_setup_required");
  assert.equal(b.jar.size, 0, "no cookies before MFA");
  assert.equal((await b.call("GET", api("/me"))).status, 401);

  const challengeToken = login.data.challengeToken;
  const begin = await b.call("POST", api("/mfa/setup/begin"), { body: { challengeToken } });
  assert.match(begin.data.otpauthUri, /^otpauth:\/\/totp\//);
  const wrong = await b.call("POST", api("/mfa/setup/confirm"), { body: { challengeToken, code: "000000" } });
  assert.equal(wrong.status, 401);
  assert.equal(b.jar.size, 0);

  const ok = await b.call("POST", api("/mfa/setup/confirm"), {
    body: { challengeToken, code: M.totpAt(begin.data.secret, M.totpStep()) },
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.recoveryCodes.length, 10);
  assert.ok(b.jar.has("hm_admin_at") && b.jar.has("hm_admin_rt"));
  assert.ok(ok.data.csrfToken);
  assert.equal(ok.data.admin.mfaEnabled, true);
  assert.ok(!("passwordHash" in ok.data.admin));

  // secret stored encrypted, recovery codes stored hashed
  const raw = await M.Admin.collection.findOne({ email: "owner@example.com" });
  assert.ok(!JSON.stringify(raw).includes(begin.data.secret));
  assert.ok(raw.recoveryCodes.every((c) => c.hash.startsWith("$argon2id$")));
  assert.equal(raw.mfa.pendingSecretEnc, undefined);
});

test("login → MFA verify; wrong codes fail; a used code cannot be replayed", { skip }, async () => {
  await makeSuper();
  const { secret } = await enrolAndSignIn();
  await M.Admin.updateOne({ email: "owner@example.com" }, { $set: { "mfa.lastUsedStep": 0 } });
  const b: any = browser();
  const login = await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
  assert.equal(login.data.stage, "mfa_required");
  const t = login.data.challengeToken;
  assert.equal((await b.call("POST", api("/mfa/verify"), { body: { challengeToken: t, code: "123456" } })).status, 401);
  const code = M.totpAt(secret, M.totpStep());
  assert.equal((await b.call("POST", api("/mfa/verify"), { body: { challengeToken: t, code } })).status, 200);

  const b2: any = browser();
  const l2 = await b2.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
  const replay = await b2.call("POST", api("/mfa/verify"), { body: { challengeToken: l2.data.challengeToken, code } });
  assert.equal(replay.status, 401, "same TOTP code must not work twice");
});

test("the MFA challenge token cannot be used as a session", { skip }, async () => {
  await makeSuper();
  const b: any = browser();
  const login = await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
  b.jar.set("hm_admin_at", login.data.challengeToken);
  assert.equal((await b.call("GET", api("/me"))).status, 401);
});

test("recovery codes work exactly once and are case/dash tolerant", { skip }, async () => {
  await makeSuper();
  const { recoveryCodes } = await enrolAndSignIn();
  const attempt = async (rc) => {
    const b: any = browser();
    const login = await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
    return b.call("POST", api("/mfa/verify"), { body: { challengeToken: login.data.challengeToken, recoveryCode: rc } });
  };
  const first = await attempt(recoveryCodes[0].toLowerCase().replace("-", ""));
  assert.equal(first.status, 200);
  assert.equal(first.data.remainingRecoveryCodes, 9);
  assert.equal((await attempt(recoveryCodes[0])).status, 401, "used code is dead");
  assert.equal((await attempt("AAAAA-AAAAA")).status, 401);
  assert.equal((await attempt(recoveryCodes[1])).status, 200);
});

test("signed-in admin can regenerate recovery codes (needs a fresh TOTP); old codes stop working", { skip }, async () => {
  await makeSuper();
  const { b, secret, recoveryCodes }: any = await enrolAndSignIn();
  await M.Admin.updateOne({ email: "owner@example.com" }, { $set: { "mfa.lastUsedStep": 0 } });
  const bad = await b.call("POST", api("/mfa/recovery-codes/regenerate"), { body: { code: "111111" } });
  assert.equal(bad.status, 401);
  const ok = await b.call("POST", api("/mfa/recovery-codes/regenerate"), { body: { code: M.totpAt(secret, M.totpStep()) } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.recoveryCodes.length, 10);
  assert.notEqual(ok.data.recoveryCodes[0], recoveryCodes[0]);
  const b2: any = browser();
  const login = await b2.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
  const old = await b2.call("POST", api("/mfa/verify"), { body: { challengeToken: login.data.challengeToken, recoveryCode: recoveryCodes[0] } });
  assert.equal(old.status, 401);
});

test("lockout after repeated wrong passwords", { skip }, async () => {
  await makeSuper();
  const b: any = browser();
  const codes = [];
  for (let i = 0; i < 6; i += 1)
    codes.push((await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: "Wrong-Password-1!" } })).status);
  assert.deepEqual(codes, [401, 401, 401, 401, 429, 429]);
  const correct = await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
  assert.equal(correct.status, 429, "locked even with the right password");
});

// ── session cookies, CSRF, /me ───────────────────────────────────────────────
test("session cookies are HttpOnly, scoped, and tokens are never in the JSON body", { skip }, async () => {
  await makeSuper();
  const b: any = browser();
  const login = await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
  const begin = await b.call("POST", api("/mfa/setup/begin"), { body: { challengeToken: login.data.challengeToken } });
  const res = await fetch(base + api("/mfa/setup/confirm"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "X-Requested-With": "hiremate-admin" },
    body: JSON.stringify({ challengeToken: login.data.challengeToken, code: M.totpAt(begin.data.secret, M.totpStep()) }),
  });
  const cookies = res.headers.getSetCookie();
  const at = cookies.find((c) => c.startsWith("hm_admin_at="));
  const rt = cookies.find((c) => c.startsWith("hm_admin_rt="));
  for (const c of [at, rt]) {
    assert.match(c, /HttpOnly/i);
    assert.match(c, /SameSite=Lax/i);
  }
  assert.match(at, /Path=\/api\/admin(;|$)/);
  assert.match(rt, /Path=\/api\/admin\/auth(;|$)/);
  const body = await res.json();
  assert.ok(!JSON.stringify(body).includes("hm_admin"));
  assert.ok(!("accessToken" in (body as any)) && !("refreshToken" in (body as any)));
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("/me works with the cookie; state-changing calls need Origin, X-Requested-With and CSRF token", { skip }, async () => {
  await makeSuper();
  const { b }: any = await enrolAndSignIn();
  const me = await b.call("GET", api("/me"));
  assert.equal(me.status, 200);
  assert.equal(me.data.admin.accountType, "super_admin");

  const noCsrf = await b.call("POST", api("/sessions/revoke-others"), { sendCsrf: false });
  assert.equal(noCsrf.status, 403);
  const wrongCsrf = await b.call("POST", api("/sessions/revoke-others"), { sendCsrf: false, headers: { "X-CSRF-Token": "forged" } });
  assert.equal(wrongCsrf.status, 403);
  const noHeader = await b.call("POST", api("/sessions/revoke-others"), { xrw: false });
  assert.equal(noHeader.status, 403);
  const evil = await b.call("POST", api("/sessions/revoke-others"), { origin: "https://evil.example" });
  assert.equal(evil.status, 403);
  assert.equal((await b.call("POST", api("/sessions/revoke-others"))).status, 200);
});

test("CORS: credentialed only for allowed origins on /api/admin", { skip }, async () => {
  const pre = await fetch(base + api("/login"), {
    method: "OPTIONS",
    headers: { Origin: "http://localhost:3000", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type,x-requested-with" },
  });
  assert.equal(pre.headers.get("access-control-allow-credentials"), "true");
  assert.equal(pre.headers.get("access-control-allow-origin"), "http://localhost:3000");
  const evil = await fetch(base + api("/login"), {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
  });
  assert.notEqual(evil.headers.get("access-control-allow-origin"), "https://evil.example");
});

// ── refresh rotation, expiry, logout, revocation ─────────────────────────────
test("refresh rotates the token; the old one stops working", { skip }, async () => {
  await makeSuper();
  const { b }: any = await enrolAndSignIn();
  const oldRt = b.jar.get("hm_admin_rt");
  const oldCsrf = b.csrf;

  const r = await b.call("POST", api("/refresh"));
  assert.equal(r.status, 200);
  assert.notEqual(b.jar.get("hm_admin_rt"), oldRt);
  assert.notEqual(r.data.csrfToken, oldCsrf);
  assert.equal(r.data.admin.email, "owner@example.com");
  assert.equal((await b.call("GET", api("/me"))).status, 200);

  // old CSRF token no longer valid after rotation
  const stale = await b.call("POST", api("/sessions/revoke-others"), { headers: { "X-CSRF-Token": oldCsrf }, sendCsrf: false });
  assert.equal(stale.status, 403);

  // replaying the OLD refresh token immediately → rejected, but inside the grace window the session survives
  const thief: any = browser();
  thief.jar.set("hm_admin_rt", oldRt);
  assert.equal((await thief.call("POST", api("/refresh"))).status, 401);
  assert.equal((await b.call("GET", api("/me"))).status, 200);
});

test("refresh-token reuse outside the grace window revokes the whole session", { skip }, async () => {
  await makeSuper();
  const { b }: any = await enrolAndSignIn();
  const oldRt = b.jar.get("hm_admin_rt");
  await b.call("POST", api("/refresh"));
  await M.AdminSession.updateMany({}, { $set: { rotatedAt: new Date(Date.now() - 60_000) } });

  const thief: any = browser();
  thief.jar.set("hm_admin_rt", oldRt);
  assert.equal((await thief.call("POST", api("/refresh"))).status, 401);

  assert.equal((await b.call("GET", api("/me"))).status, 401, "legitimate session is revoked too");
  assert.equal((await b.call("POST", api("/refresh"))).status, 401);
  assert.ok(await M.Activity.findOne({ event: "refresh_token_reuse" }));
});

test("expired session: refresh and access both fail", { skip }, async () => {
  await makeSuper();
  const { b }: any = await enrolAndSignIn();
  await M.AdminSession.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await b.call("GET", api("/me"))).status, 401);
  assert.equal((await b.call("POST", api("/refresh"))).status, 401);
});

test("expired access token is rejected, then refresh restores access", { skip }, async () => {
  await makeSuper();
  const { b }: any = await enrolAndSignIn();
  const session = await M.AdminSession.findOne();
  const admin = await M.Admin.findOne();
  b.jar.set(
    "hm_admin_at",
    M.signAdminAccessToken({ adminId: admin._id, sessionId: session._id, tokenVersion: 0 }, { expiresIn: -30 }),
  );
  assert.equal((await b.call("GET", api("/me"))).status, 401);
  assert.equal((await b.call("POST", api("/refresh"))).status, 200);
  assert.equal((await b.call("GET", api("/me"))).status, 200);
});

test("logout revokes the session server-side and clears cookies", { skip }, async () => {
  await makeSuper();
  const { b }: any = await enrolAndSignIn();
  const saved = new Map(b.jar);
  const out = await b.call("POST", api("/logout"));
  assert.equal(out.status, 200);
  assert.equal(b.jar.size, 0);
  const replay: any = browser();
  for (const [k, v] of saved) replay.jar.set(k, v);
  assert.equal((await replay.call("GET", api("/me"))).status, 401, "old access cookie is dead server-side");
  assert.equal((await replay.call("POST", api("/refresh"))).status, 401);
});

test("sessions: list, revoke one, revoke others, revoke all", { skip }, async () => {
  await makeSuper();
  const { b: a, secret }: any = await enrolAndSignIn();
  const b: any = await signInWithMfa(secret);
  const c: any = await signInWithMfa(secret);

  const list = await a.call("GET", api("/sessions"));
  assert.equal(list.data.sessions.length, 3);
  assert.equal(list.data.sessions.filter((s) => s.current).length, 1);

  const other = list.data.sessions.find((s) => !s.current);
  assert.equal((await a.call("POST", api(`/sessions/${other.id}/revoke`))).status, 200);
  assert.equal((await a.call("GET", api("/sessions"))).data.sessions.length, 2);
  assert.equal((await a.call("POST", api("/sessions/not-an-id/revoke"))).status, 400);
  assert.equal((await a.call("POST", api(`/sessions/${other.id}/revoke`))).status, 404);

  const rev = await a.call("POST", api("/sessions/revoke-others"));
  assert.equal(rev.data.revoked, 1);
  const alive = [await b.call("GET", api("/me")), await c.call("GET", api("/me"))].map((r) => r.status);
  assert.equal(alive.filter((s) => s === 200).length, 0, "both other browsers are signed out");
  assert.equal((await a.call("GET", api("/me"))).status, 200);

  const all = await a.call("POST", api("/sessions/revoke-all"));
  assert.equal(all.status, 200);
  assert.equal((await a.call("GET", api("/me"))).status, 401);
  assert.equal((await M.Admin.findOne()).tokenVersion, 1);
});

test("one admin cannot revoke another admin's session", { skip }, async () => {
  await makeSuper();
  const { b }: any = await enrolAndSignIn();
  const staff = await M.Admin.create({
    name: "Staff", email: "staff@example.com", accountType: "staff_admin",
    passwordHash: await (await import("bcryptjs")).default.hash(PASSWORD, 4),
  });
  const sb: any = browser();
  const login = await sb.call("POST", api("/login"), { body: { email: "staff@example.com", password: PASSWORD } });
  assert.equal(login.data.stage, "authenticated", "staff without MFA signs in with password only");
  const mine = (await b.call("GET", api("/sessions"))).data.sessions[0];
  assert.equal((await sb.call("POST", api(`/sessions/${mine.id}/revoke`))).status, 404);
  assert.equal((await b.call("GET", api("/me"))).status, 200);
  assert.equal(String(staff._id).length, 24);
});

test("login activity records successes and failures", { skip }, async () => {
  await makeSuper();
  const b: any = browser();
  await b.call("POST", api("/login"), { body: { email: "owner@example.com", password: "Wrong-Password-1!" } });
  const { b: signed }: any = await enrolAndSignIn();
  const act = await signed.call("GET", api("/activity"));
  const events = act.data.activity.map((a) => a.event);
  assert.ok(events.includes("login_failed") && events.includes("login_success") && events.includes("mfa_enabled"));
});

// ── disabled admin ───────────────────────────────────────────────────────────
test("disabled admin: cannot sign in, and live sessions stop working", { skip }, async () => {
  await makeSuper();
  const { b, secret }: any = await enrolAndSignIn();
  assert.equal((await b.call("GET", api("/me"))).status, 200);
  await M.Admin.updateOne({ email: "owner@example.com" }, { $set: { status: "disabled" } });

  assert.equal((await b.call("GET", api("/me"))).status, 401);
  assert.equal((await b.call("POST", api("/refresh"))).status, 401);
  const fresh: any = browser();
  const login = await fresh.call("POST", api("/login"), { body: { email: "owner@example.com", password: PASSWORD } });
  assert.equal(login.status, 403);
  assert.equal(fresh.jar.size, 0);
  void secret;
});

// ── Worker / Employer isolation + permissions ────────────────────────────────
test("Worker and Employer tokens cannot reach any Admin API", { skip }, async () => {
  await makeSuper();
  const workerToken = M.signWorkerToken({ _id: "507f1f77bcf86cd799439011", phone: "9876543210" });
  const employerToken = M.signEmployerToken({ _id: "507f1f77bcf86cd799439012" });
  for (const token of [workerToken, employerToken]) {
    for (const path of [api("/me"), api("/sessions"), api("/activity"), "/api/admin/dashboard/summary"]) {
      const asBearer = await fetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
      assert.equal(asBearer.status, 401, `Bearer ${path}`);
      const asCookie = await fetch(base + path, { headers: { Cookie: `hm_admin_at=${token}` } });
      assert.equal(asCookie.status, 401, `cookie ${path}`);
    }
    const asRefresh = await fetch(base + api("/refresh"), {
      method: "POST",
      headers: { Origin: "http://localhost:3000", "X-Requested-With": "hiremate-admin", Cookie: `hm_admin_rt=${token}` },
    });
    assert.equal(asRefresh.status, 401);
  }
});

test("Admin tokens do not work on the Worker / Employer APIs", { skip }, async () => {
  await makeSuper();
  const { b } = await enrolAndSignIn();
  const adminAccess = b.jar.get("hm_admin_at");
  const res = await fetch(base + "/api/auth/me", { headers: { Authorization: `Bearer ${adminAccess}` } });
  assert.equal(res.status, 401);
  const emp = await fetch(base + "/api/employer/dashboard", { headers: { Authorization: `Bearer ${adminAccess}` } });
  assert.ok([401, 404].includes(emp.status));
});

test("requireAdminPermission: Super Admin passes, Staff needs dashboard.view", { skip }, async () => {
  await makeSuper();
  const { b }: any = await enrolAndSignIn();
  const ok = await b.call("GET", "/api/admin/dashboard/summary");
  assert.equal(ok.status, 200);
  assert.deepEqual(Object.keys(ok.data.totals).sort(), ["applications", "employers", "jobs", "workers"]);

  const bcrypt = (await import("bcryptjs")).default;
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  await M.Admin.create({ name: "Staff", email: "staff@example.com", accountType: "staff_admin", passwordHash });
  const s: any = browser();
  await s.call("POST", api("/login"), { body: { email: "staff@example.com", password: PASSWORD } });
  assert.equal((await s.call("GET", "/api/admin/dashboard/summary")).status, 403);
  await M.Admin.updateOne({ email: "staff@example.com" }, { $set: { permissions: ["dashboard.view"] } });
  assert.equal((await s.call("GET", "/api/admin/dashboard/summary")).status, 200);
});

test("no public admin registration route exists", { skip }, async () => {
  for (const path of ["/api/admin/register", "/api/admin/auth/register", "/api/admin/auth/signup", "/api/admin/create"]) {
    const res = await fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "X-Requested-With": "hiremate-admin" },
      body: JSON.stringify({ name: "X", email: "x@example.com", password: PASSWORD }),
    });
    assert.equal(res.status, 404, path);
  }
  assert.equal(await M.Admin.countDocuments(), 0);
});
