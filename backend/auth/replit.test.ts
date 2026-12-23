import assert from "node:assert/strict";
import test from "node:test";
import { isReplitAuthorizationDenied, isVerifiedEmailClaim } from "./replit";
import { getSafeAppReturnPath } from "../../shared/auth-navigation";
import { getLoginReturnPath } from "../../frontend/src/lib/auth-utils";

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

test("recognizes a user-declined Replit authorization without treating it as an app crash", () => {
  assert.equal(isReplitAuthorizationDenied({ error: "access_denied" }), true);
  assert.equal(isReplitAuthorizationDenied({ error: "invalid_grant" }), false);
  assert.equal(isReplitAuthorizationDenied(new Error("request failed")), false);
  assert.equal(isReplitAuthorizationDenied(null), false);
});

test("preserves safe in-app login destinations including query and hash", () => {
  assert.equal(
    getSafeAppReturnPath("/checkout?step=payment#details"),
    "/checkout?step=payment#details",
  );
});

test("rejects external, scheme-relative, and backslash-normalized login destinations", () => {
  assert.equal(getSafeAppReturnPath("https://example.com/private"), "/");
  assert.equal(getSafeAppReturnPath("//example.com/private"), "/");
  assert.equal(getSafeAppReturnPath("/\\example.com/private"), "/");
  assert.equal(getSafeAppReturnPath("/checkout", "/seller"), "/checkout");
});

test("login restores both current and legacy destination parameters safely", () => {
  assert.equal(getLoginReturnPath(new URLSearchParams("next=%2Fcheckout")), "/checkout");
  assert.equal(
    getLoginReturnPath(new URLSearchParams("returnTo=%2Fadmin%2Foverview&next=%2Fcheckout")),
    "/admin/overview",
  );
  assert.equal(
    getLoginReturnPath(new URLSearchParams("next=%2F%5Cexample.com"), "/seller"),
    "/seller",
  );
});