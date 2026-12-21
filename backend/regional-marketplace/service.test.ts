import assert from "node:assert/strict";
import test from "node:test";
import { isWithinMarketplaceRadius } from "./service";

test("worldwide discovery does not require public coordinates", () => {
  assert.equal(isWithinMarketplaceRadius(undefined, undefined, false), true);
});

test("radius filters exclude sellers without a public business location", () => {
  assert.equal(isWithinMarketplaceRadius(2, 5, false), false);
  assert.equal(isWithinMarketplaceRadius(undefined, 5, true), false);
});

test("radius filters include only verified distance values within the requested range", () => {
  assert.equal(isWithinMarketplaceRadius(5, 5, true), true);
  assert.equal(isWithinMarketplaceRadius(5.1, 5, true), false);
  assert.equal(isWithinMarketplaceRadius(Number.NaN, 5, true), false);
});
