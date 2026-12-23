import assert from "node:assert/strict";
import { test } from "node:test";
import {
  convertCurrencyMinor,
  createMoneySnapshot,
  hasFreshRatesFor,
  toCurrencyMinor,
} from "./money-conversion";

const rates = { GBP: 1, EUR: 1.2, INR: 105, JPY: 200 };

test("converts mixed-source minor amounts through the GBP base with currency precision", () => {
  assert.equal(convertCurrencyMinor(toCurrencyMinor(10, "EUR"), "EUR", "INR", rates), 87500n);
  assert.equal(convertCurrencyMinor(toCurrencyMinor(100, "JPY"), "JPY", "GBP", rates), 50n);
  assert.equal(convertCurrencyMinor(toCurrencyMinor(10, "GBP"), "GBP", "GBP", rates), 1000n);
});

test("rounds converted amounts once to target minor-unit precision", () => {
  assert.equal(convertCurrencyMinor(toCurrencyMinor(0.01, "EUR"), "EUR", "INR", rates), 88n);
});

test("records original and settlement amounts with a provider timestamp", () => {
  assert.deepEqual(
    createMoneySnapshot(1234n, "EUR", "INR", rates, "ExchangeRate-API", "2026-12-21T00:00:00.000Z"),
    {
      originalCurrency: "EUR",
      originalAmountMinor: "1234",
      settlementCurrency: "INR",
      settlementAmountMinor: "107975",
      appliedRate: 87.5,
      rateBaseCurrency: "GBP",
      rateSource: "ExchangeRate-API",
      rateTimestamp: "2026-12-21T00:00:00.000Z",
      originalMinorDigits: 2,
      settlementMinorDigits: 2,
    },
  );
});

test("rejects missing provider rates and refuses stale or unavailable snapshots", () => {
  assert.throws(() => convertCurrencyMinor(100n, "USD", "GBP", rates), /verified exchange rate is unavailable/);
  assert.equal(hasFreshRatesFor({ rates, stale: false }, ["EUR", "INR"]), true);
  assert.equal(hasFreshRatesFor({ rates, stale: true }, ["EUR", "INR"]), false);
  assert.equal(hasFreshRatesFor({ rates, unavailable: true }, ["EUR"]), false);
  assert.equal(hasFreshRatesFor({ rates: { GBP: 1 } }, ["EUR"]), false);
});
