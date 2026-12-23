import test from "node:test";
import assert from "node:assert/strict";
import { isProviderCountryCapabilityApproved } from "./country-capability";

const now = new Date("2026-12-21T12:00:00.000Z");
const approved = {
  countryCoverageApproved: true,
  coverageVerifiedAt: "2026-12-01T00:00:00.000Z",
  supportedBuyerCountries: ["GB", "IN"],
  supportedSellerCountries: ["GB", "IN"],
  supportedCurrencies: ["GBP", "INR"],
  supportedPaymentMethods: ["card"],
  crossBorderApproved: false,
};

test("allows an explicitly approved domestic country, currency, and method combination", () => {
  assert.equal(isProviderCountryCapabilityApproved({
    config: approved,
    buyerCountry: "GB",
    sellerCountry: "GB",
    currency: "GBP",
    paymentMethod: "card",
    at: now,
  }), true);
});

test("rejects cross-border use until the provider has explicit approval", () => {
  assert.equal(isProviderCountryCapabilityApproved({
    config: approved,
    buyerCountry: "GB",
    sellerCountry: "IN",
    currency: "GBP",
    paymentMethod: "card",
    at: now,
  }), false);
});

test("rejects unlisted currencies and stale country-coverage evidence", () => {
  assert.equal(isProviderCountryCapabilityApproved({
    config: approved,
    buyerCountry: "GB",
    sellerCountry: "GB",
    currency: "USD",
    paymentMethod: "card",
    at: now,
  }), false);
  assert.equal(isProviderCountryCapabilityApproved({
    config: { ...approved, coverageVerifiedAt: "2024-01-01T00:00:00.000Z" },
    buyerCountry: "GB",
    sellerCountry: "GB",
    currency: "GBP",
    paymentMethod: "card",
    at: now,
  }), false);
});
