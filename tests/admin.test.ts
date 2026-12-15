// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOwner, isSuperAdmin, superAdminEmails, superAdminRole } from "../src/lib/superAdmin";
import { errorSummary } from "../src/lib/errorSummary";

const verified = new Date();

test("superAdminEmails reads a comma-separated list, ignoring case and blanks", () => {
  assert.deepEqual(superAdminEmails(" A@x.com, ,b@Y.com "), ["a@x.com", "b@y.com"]);
  assert.deepEqual(superAdminEmails(undefined), []);
  assert.deepEqual(superAdminEmails(""), []);
});

test("superAdminRole: owners from the list, added people only with a grant, never unverified", () => {
  const list = "boss@example.com", verified = new Date();
  const boss = { email: "Boss@Example.com", emailVerifiedAt: verified };
  const pal = { email: "pal@example.com", emailVerifiedAt: verified };
  assert.equal(superAdminRole(boss, false, list), "owner");
  assert.equal(superAdminRole(boss, true, list), "owner");
  assert.equal(superAdminRole(pal, true, list), "admin");
  assert.equal(superAdminRole(pal, false, list), null);
  assert.equal(superAdminRole({ ...pal, emailVerifiedAt: null }, true, list), null);
  assert.equal(superAdminRole(null, true, list), null);
  assert.equal(isOwner(pal, list), false);
  assert.equal(isOwner(boss, list), true);
  assert.equal(isSuperAdmin(pal, list, true), true);
});

test("isSuperAdmin lets in only listed, verified accounts", () => {
  const list = "boss@example.com";
  assert.equal(isSuperAdmin({ email: "Boss@Example.com", emailVerifiedAt: verified }, list), true);
  assert.equal(isSuperAdmin({ email: "boss@example.com", emailVerifiedAt: null }, list), false);
  assert.equal(isSuperAdmin({ email: "someone@example.com", emailVerifiedAt: verified }, list), false);
  assert.equal(isSuperAdmin(null, list), false);
  assert.equal(isSuperAdmin({ email: "boss@example.com", emailVerifiedAt: verified }, ""), false);
  assert.equal(isSuperAdmin({ email: "boss@example.com", emailVerifiedAt: verified }, undefined), false);
});

test("errorSummary keeps the first line, hides emails and cuts long messages", () => {
  assert.equal(errorSummary(new TypeError("bad thing\n  at foo")), "TypeError: bad thing");
  assert.equal(errorSummary(new Error("no user ana.b+1@mail.example.org here")), "Error: no user <email> here");
  assert.equal(errorSummary("x".repeat(500)).length, 300);
  assert.equal(errorSummary(null), "null");
});
