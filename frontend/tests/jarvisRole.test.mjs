import test from "node:test";
import assert from "node:assert/strict";
import { resolveJarvisRole } from "../src/lib/adminRoute.ts";

const worker = { authenticated: true, role: "worker", userId: "w1" };
const employer = { authenticated: true, role: "employer", userId: "e1" };
const signedOut = { authenticated: false, role: null, userId: "" };
const adminIn = { status: "authenticated", id: "a1" };
const adminOut = { status: "unauthenticated", id: null };
const adminLoading = { status: "loading", id: null };

test("every /admin/* page serves the Admin role, even with a Worker session still stored in the browser", () => {
  for (const pathname of ["/admin", "/admin/dashboard", "/admin/workers/123", "/admin/login"]) {
    const r = resolveJarvisRole({ pathname, admin: adminIn, site: worker });
    assert.equal(r.role, "admin", pathname);
    assert.equal(r.adminGuest, false);
    assert.equal(r.identityKey, "admin:a1");
  }
  assert.equal(resolveJarvisRole({ pathname: "/admin/jobs", admin: adminIn, site: employer }).role, "admin");
});

test("signed-out admin on a protected admin page never falls back to the Worker / Employer role", () => {
  const r = resolveJarvisRole({ pathname: "/admin/dashboard", admin: adminOut, site: worker });
  assert.equal(r.role, null);
  assert.equal(r.identityKey, null);
});

test("sign-in and recovery screens get the Admin role in guest (signed-out help) mode", () => {
  for (const pathname of ["/admin/login", "/admin/login/", "/admin/recover"]) {
    const r = resolveJarvisRole({ pathname, admin: adminOut, site: worker });
    assert.deepEqual(r, { role: "admin", adminGuest: true, identityKey: "admin:guest" }, pathname);
  }
});

test("nothing is shown while the admin session is still being restored", () => {
  assert.equal(resolveJarvisRole({ pathname: "/admin/login", admin: adminLoading, site: signedOut }).role, null);
  assert.equal(resolveJarvisRole({ pathname: "/admin/dashboard", admin: null, site: worker }).role, null);
});

test("outside /admin the signed-in Worker or Employer is served, and an admin session never leaks in", () => {
  assert.deepEqual(resolveJarvisRole({ pathname: "/worker-dashboard", admin: adminIn, site: worker }), {
    role: "worker",
    adminGuest: false,
    identityKey: "worker:w1",
  });
  assert.equal(resolveJarvisRole({ pathname: "/employer-dashboard", admin: adminIn, site: employer }).role, "employer");
  assert.equal(resolveJarvisRole({ pathname: "/jobs", admin: adminIn, site: signedOut }).role, null);
  assert.equal(resolveJarvisRole({ pathname: "/", admin: null, site: signedOut }).role, null);
});

test("route matching is segment-aware: /administrator is not an admin route", () => {
  assert.equal(resolveJarvisRole({ pathname: "/administrator", admin: adminIn, site: worker }).role, "worker");
  assert.equal(resolveJarvisRole({ pathname: "/adminish/x", admin: adminIn, site: employer }).role, "employer");
});

test("each role has its own identity key, so switching roles always wipes the conversation", () => {
  const keys = [
    resolveJarvisRole({ pathname: "/admin/dashboard", admin: adminIn, site: worker }).identityKey,
    resolveJarvisRole({ pathname: "/worker-dashboard", admin: adminIn, site: worker }).identityKey,
    resolveJarvisRole({ pathname: "/employer-dashboard", admin: adminIn, site: employer }).identityKey,
    resolveJarvisRole({ pathname: "/admin/login", admin: adminOut, site: worker }).identityKey,
  ];
  assert.equal(new Set(keys).size, keys.length);
});
