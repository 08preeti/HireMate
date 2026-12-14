import test from "node:test";
import assert from "node:assert/strict";
import { canManageUsers, detectIntent, parseAccountAction } from "../src/lib/adminAssistantKnowledge.ts";

const action = (text) => {
  const intent = detectIntent(text);
  return intent.type === "account_action" ? intent.request : null;
};

test("the phrases from the real session are now understood", () => {
  assert.deepEqual(action("so active sham"), { action: "reactivate", entity: "any", name: "sham", pronoun: false, reason: "" });
  assert.deepEqual(action("i want to suspened Employee Saurabh"), { action: "suspend", entity: "any", name: "saurabh", pronoun: false, reason: "" });
});

test("the last verb wins, and a name given earlier in the sentence is kept", () => {
  const r = action("i suspended Employee Sham now i want to active him");
  assert.equal(r.action, "reactivate");
  assert.equal(r.name, "sham");
});

test("pronouns point back at the previous account", () => {
  const r = action("activate him");
  assert.equal(r.action, "reactivate");
  assert.equal(r.pronoun, true);
  assert.equal(r.name, "");
});

test("worker / employer words and an inline reason are picked apart", () => {
  assert.deepEqual(action("suspend worker Ramesh Pawar because he no showed twice"), {
    action: "suspend",
    entity: "worker",
    name: "ramesh pawar",
    pronoun: false,
    reason: "he no showed twice",
  });
  assert.equal(action("reactivate employer varun thakur").entity, "employer");
  assert.equal(action("ban rohit pagare for fake jobs").reason, "fake jobs");
});

test("questions, statistics and settings are never mistaken for an account action", () => {
  for (const text of [
    "how do I suspend an account?",
    "suspended accounts",
    "who is suspended",
    "show suspended employers",
    "active work",
    "active jobs",
    "enable maintenance mode",
    "what can I access?",
    "platform snapshot",
    "sham was suspended yesterday",
    "employer",
  ]) {
    assert.equal(action(text), null, text);
  }
  assert.equal(detectIntent("how do I suspend an account?").type, "how_to");
  assert.equal(detectIntent("suspended accounts").type, "suspended");
});

test("a bare 'active' with nothing after it is not an order", () => {
  assert.equal(parseAccountAction("active"), null);
});

test("only admins with users.manage (or the Super Admin) may change accounts", () => {
  assert.equal(canManageUsers(null), false);
  assert.equal(canManageUsers({ accountType: "staff_admin", permissions: ["users.view"] }), false);
  assert.equal(canManageUsers({ accountType: "staff_admin", permissions: ["users.view", "users.manage"] }), true);
  assert.equal(canManageUsers({ accountType: "super_admin", permissions: [] }), true);
});