import assert from "node:assert/strict";
import test from "node:test";
import { isVerifiedEmailClaim } from "./replit";

test("accepts an omitted Replit email verification claim", () => {
  assert.equal(isVerifiedEmailClaim(undefined), true);
  assert.equal(isVerifiedEmailClaim(null), true);
});

test("accepts affirmative Replit email verification claims", () => {
  assert.equal(isVerifiedEmailClaim(true), true);
  assert.equal(isVerifiedEmailClaim("true"), true);
});

test("rejects explicit negative or malformed verification claims", () => {
  assert.equal(isVerifiedEmailClaim(false), false);
  assert.equal(isVerifiedEmailClaim("false"), false);
  assert.equal(isVerifiedEmailClaim(1), false);
  assert.equal(isVerifiedEmailClaim("yes"), false);
});