import test from "node:test";
import assert from "node:assert/strict";
import { resolveTaxPolicy } from "./jurisdiction-policy";

test("preserves the existing UK goods checkout without inventing a rate", () => {
  const result = resolveTaxPolicy({
    sellerCountries: ["GB"],
    destinationCountry: "gb",
    productCategories: ["produce"],
    transactionType: "goods",
    asOf: new Date("2026-12-21T12:00:00.000Z"),
  }, "GBP", 0n);

  assert.equal(result.supported, true);
  if (!result.supported) return;
  assert.equal(result.snapshot.status, "legacy_no_additional_tax");
  assert.equal(result.snapshot.rate, null);
  assert.equal(result.snapshot.amountMinor, "0");
  assert.equal(result.snapshot.responsibility, "unassigned");
  assert.equal(result.snapshot.ruleVersion, "gb-legacy-no-additional-tax-v1");
});

for (const destinationCountry of ["IN", "DE", "US", "CA", "AU"]) {
  test(`returns an explicit unsupported result for ${destinationCountry} without an approved rule`, () => {
    const result = resolveTaxPolicy({
      sellerCountries: ["GB"],
      destinationCountry,
      productCategories: ["produce"],
      transactionType: "goods",
    }, "GBP", 500n);

    assert.equal(result.supported, false);
    if (result.supported) return;
    assert.equal(result.code, "unsupported_tax_jurisdiction");
    assert.equal(result.jurisdiction, destinationCountry);
  });
}

test("requires an explicit delivery jurisdiction", () => {
  const result = resolveTaxPolicy({
    sellerCountries: ["GB"],
    productCategories: ["produce"],
    transactionType: "goods",
  }, "GBP", 500n);

  assert.equal(result.supported, false);
  if (result.supported) return;
  assert.equal(result.code, "tax_jurisdiction_required");
});

test("does not apply the legacy UK rule before its effective date", () => {
  const result = resolveTaxPolicy({
    sellerCountries: ["GB"],
    destinationCountry: "GB",
    productCategories: ["produce"],
    transactionType: "goods",
    asOf: new Date("2019-12-31T23:59:59.000Z"),
  }, "GBP", 0n);

  assert.equal(result.supported, false);
  if (result.supported) return;
  assert.equal(result.code, "unsupported_tax_jurisdiction");
});
