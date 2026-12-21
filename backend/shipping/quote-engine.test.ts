import test from "node:test";
import assert from "node:assert/strict";
import { buildCheckoutFulfillmentQuotes, calculateQuotesFromCoords, resolveCheckoutFulfillmentQuote } from "./quote-engine";
import { getAdapter } from "./adapters";

test("does not fabricate collection or farmer-delivery options without provider quotes", () => {
  assert.deepEqual(buildCheckoutFulfillmentQuotes([]), []);
  assert.equal(resolveCheckoutFulfillmentQuote([], { partnerId: "buyer-collection", service: "scheduled" }), undefined);
});

test("only returns quotes with active provider country, service, and product capability", () => {
  const domestic = calculateQuotesFromCoords({
    pickup: { lat: 51.5, lng: -0.1, country: "GB" },
    drop: { lat: 53.4, lng: -2.2, country: "GB" },
    items: [{ name: "Fresh produce", quantity: 1, weightKg: 1 }],
  });
  assert.ok(domestic.quotes.every((quote) => quote.routeType === "domestic" && quote.rateType === "indicative"));

  const crossBorder = calculateQuotesFromCoords({
    pickup: { lat: 51.5, lng: -0.1, country: "GB" },
    drop: { lat: 28.6, lng: 77.2, country: "IN" },
    items: [{ name: "Fresh produce", quantity: 1, weightKg: 1 }],
  });
  assert.deepEqual(crossBorder.quotes, []);
});

test("unconfigured carriers cannot create simulated tracking", async () => {
  const adapter = getAdapter("ups");
  assert.equal(adapter.isLive(), false);
  await assert.rejects(
    adapter.bookShipment({ id: "shipment-test" } as never),
    /No live shipping provider is configured/,
  );
});
