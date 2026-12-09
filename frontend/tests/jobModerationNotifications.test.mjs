import test from "node:test";
import assert from "node:assert/strict";
import { localizedNotification } from "../src/i18n/notifications.ts";

const base = { _id: "1", isRead: false, createdAt: "2026-12-08T00:00:00Z", title: "server", message: "server" };

test("job_moderated keeps the admin's reason in every language", () => {
  const n = { ...base, type: "job_moderated", meta: { moderationStatus: "rejected", reason: "Fake salary" } };
  for (const lang of ["en", "hi", "mr"]) {
    const { title, message } = localizedNotification(n, lang);
    assert.notEqual(title, "server");
    assert.ok(message.includes("Fake salary"), lang);
  }
  assert.match(localizedNotification(n, "en").title, /rejected/i);
  assert.match(localizedNotification(n, "hi").title, /अस्वीकार/);
});

test("job_moderated without a reason shows no empty 'Reason:' text", () => {
  const n = { ...base, type: "job_moderated", meta: { moderationStatus: "approved", reason: "" } };
  assert.ok(!/Note:|Reason:/.test(localizedNotification(n, "en").message));
});

test("job_unavailable is localized by outcome and never needs a reason", () => {
  for (const outcome of ["declined", "cancelled", "held"]) {
    const n = { ...base, type: "job_unavailable", meta: { moderationStatus: "suspended", outcome } };
    for (const lang of ["en", "hi", "mr"]) assert.notEqual(localizedNotification(n, lang).message, "server");
  }
  assert.match(
    localizedNotification({ ...base, type: "job_unavailable", meta: { outcome: "held" } }, "en").message,
    /not cancelled automatically/,
  );
});

test("older notifications without meta fall back to the server text", () => {
  const n = { ...base, type: "job_moderated" };
  assert.deepEqual(localizedNotification(n, "en"), { title: "server", message: "server" });
});
