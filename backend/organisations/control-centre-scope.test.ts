import test from "node:test";
import assert from "node:assert/strict";
import { resolveAdminPermissions, resolvePlatformOwnerEmail } from "./repository";
import { filterAssignedOrganisationRegions, isAssignedOrganisationRegion } from "./organisation-control-centre-repository";

const regions = [
  { id: "uk-north", countryCode: "GB", language: "en", timezone: "Europe/London" },
  { id: "in-punjab", countryCode: "IN", language: "pa", timezone: "Asia/Kolkata" },
];

test("organization dashboard filters only narrow a member's assigned region list", () => {
  assert.deepEqual(filterAssignedOrganisationRegions(regions, { country: "IN" }), [regions[1]]);
  assert.deepEqual(filterAssignedOrganisationRegions(regions, { regionId: "unknown-region" }), []);
  assert.deepEqual(filterAssignedOrganisationRegions(regions, { language: "pa", timezone: "Asia/Kolkata" }), [regions[1]]);
  assert.equal(isAssignedOrganisationRegion("uk-north", regions), true);
  assert.equal(isAssignedOrganisationRegion("unassigned", regions), false);
});

test("organization roles receive only explicit scoped permissions and overrides", () => {
  assert.deepEqual(
    resolveAdminPermissions(["dashboard.view", "users.view"], [{ code: "users.view", effect: "deny" }], false),
    ["dashboard.view"],
  );
  assert.deepEqual(resolveAdminPermissions(["dashboard.view"], [], false), ["dashboard.view"]);
});

test("global ownership requires exactly one configured account", () => {
  assert.equal(resolvePlatformOwnerEmail(" OWNER@example.com "), "owner@example.com");
  assert.equal(resolvePlatformOwnerEmail("owner@example.com,other@example.com"), null);
  assert.equal(resolvePlatformOwnerEmail("owner@example.com,owner@example.com"), "owner@example.com");
});
