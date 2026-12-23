import assert from "node:assert/strict";
import { test } from "node:test";
import type { Region } from "@shared/schema";
import { convertCurrencyAmount, formatCurrencyMinorAmount, resolveDisplayCurrency } from "../frontend/src/lib/currency";
import { detectRegionFromBrowser, getRegionMapCenter } from "../frontend/src/lib/region-detection";

const india: Region = {
  code: "IN",
  name: "India",
  currency: "INR",
  currencySymbol: "₹",
  flag: "IN",
  continent: "asia",
};

test("browser country locale selects the matching region", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { language: "en-IN" },
  });
  try {
    assert.equal(detectRegionFromBrowser([india])?.code, "IN");
  } finally {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});

test("the selected country provides a non-UK fallback map center", () => {
  assert.deepEqual(getRegionMapCenter(india), [22.5, 79]);
});

test("product prices convert from the stored source currency", () => {
  assert.equal(convertCurrencyAmount(10, "GBP", "INR", { GBP: 1, INR: 104 }), 1040);
});

test("checkout formats the exact settlement minor amount with its currency code", () => {
  assert.match(formatCurrencyMinorAmount("1234", "INR"), /INR/);
  assert.match(formatCurrencyMinorAmount("1234", "GBP"), /GBP/);
});

test("missing exchange rates never relabel an unchanged source amount", () => {
  assert.equal(resolveDisplayCurrency("GBP", "INR", { GBP: 1 }), "INR");
  assert.equal(resolveDisplayCurrency("INR", "GBP", { GBP: 1 }), "GBP");
  assert.equal(resolveDisplayCurrency("INR", "INR", { GBP: 1 }), "INR");
  assert.equal(resolveDisplayCurrency("INR", "GBP", { GBP: 1, INR: 104 }, false), "GBP");
});
