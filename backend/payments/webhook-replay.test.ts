import assert from "node:assert/strict";
import { once } from "node:events";
import { test, mock } from "node:test";
import express from "express";
import { registerPaymentWebhookRoutes } from "../modules/payments/webhooks";
import { providerRegistry } from "./provider-registry";
import { paymentRepository } from "../repositories/payment-repository";
import { paymentOperationsRepository } from "../repositories/payment-operations-repository";
import { paymentStateService } from "./payment-state-service";

test("webhook replay never applies a verified payment twice and unsigned input is rejected", async () => {
  const event = { providerEventId: "evt_unit_replay", eventType: "payment_intent.succeeded", occurredAt: new Date(),
    payment: { providerPaymentId: "pi_unit", orderId: "order_unit", status: "succeeded", amount: { currency: "GBP", amountMinor: "100" } } };
  const hashes = new Map<string, string>();
  const mocks = [
    mock.method(providerRegistry.get("stripe"), "verifyWebhook", async (_raw, headers) => {
      if (!headers["stripe-signature"]) throw new Error("missing_signature");
      return event;
    }),
    mock.method(paymentRepository, "recordWebhookEvent", async (input) => {
      const previous = hashes.get(input.providerEventId);
      if (previous) return previous === input.payloadHash ? "duplicate" : "conflict";
      hashes.set(input.providerEventId, input.payloadHash);
      return "inserted";
    }),
    mock.method(paymentRepository, "getAttemptByProviderPayment", async () => ({ id: "attempt_unit" })),
    mock.method(paymentRepository, "markWebhookEventProcessed", async () => undefined),
    mock.method(paymentOperationsRepository, "markWebhookVerified", async () => undefined),
    mock.method(paymentOperationsRepository, "recordProviderHealthEvent", async () => undefined),
    mock.method(paymentStateService, "applyVerifiedPayment", async () => undefined),
  ];
  const app = express();
  app.use(express.raw({ type: "application/json" }));
  app.use((req, _res, next) => { req.rawBody = req.body; next(); });
  registerPaymentWebhookRoutes(app);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/webhooks/payments/stripe`;
  const post = (body: string, signed = true) => fetch(url, { method: "POST", body,
    headers: { "Content-Type": "application/json", ...(signed ? { "stripe-signature": "unit-boundary-stub" } : {}) } });
  try {
    assert.equal((await post('{"id":"evt_unit_replay"}', false)).status, 401);
    assert.equal((await post('{"id":"evt_unit_replay"}')).status, 200);
    const duplicate = await post('{"id":"evt_unit_replay"}');
    assert.equal(duplicate.status, 200);
    assert.equal((await duplicate.json() as any).duplicate, true);
    assert.equal((await post('{"id":"evt_unit_replay","changed":true}')).status, 409);
    assert.equal(mocks.at(-1)!.mock.callCount(), 1);
  } finally { server.close(); for (const item of mocks) item.mock.restore(); }
});
