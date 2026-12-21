import test from "node:test";
import assert from "node:assert/strict";
import { sellerRequirements, sellerVerificationProviderAvailability } from "./requirements";

test("UK companies receive only the configured UK requirements", () => {
  const result = sellerRequirements({ country: "GB", entityType: "company" });
  assert.equal(result.supported, true);
  assert.match(result.version, /^seller-gb-/);
  assert.equal(result.requirements.find((item) => item.code === "business_registration_number")?.required, true);
  assert.equal(result.requirements.some((item) => item.code === "pan"), false);
});

test("India individuals are asked for PAN but not company registration", () => {
  const result = sellerRequirements({ country: "IN", entityType: "individual" });
  assert.equal(result.supported, true);
  assert.equal(result.requirements.find((item) => item.code === "pan")?.required, true);
  assert.equal(result.requirements.find((item) => item.code === "business_registration_number")?.required, false);
});

for (const country of ["US", "DE", "CA", "AU"]) {
  test(`${country} has no unapproved generic tax checklist or provider`, () => {
    const result = sellerRequirements({ country, entityType: "company" });
    assert.equal(result.supported, false);
    assert.deepEqual(result.requirements, []);
    assert.equal(sellerVerificationProviderAvailability(country)[0].status, "unavailable");
  });
}
