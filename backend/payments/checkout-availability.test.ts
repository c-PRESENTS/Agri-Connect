import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { test } from "node:test";
import { isCheckoutEnabled, requireCheckoutEnabled } from "./checkout-availability";
import { EligibilityService } from "./eligibility-service";

test("checkout stays paused unless explicitly enabled and rejects new requests", async () => {
  const previous = process.env.CHECKOUT_ENABLED;
  delete process.env.CHECKOUT_ENABLED;
  assert.equal(isCheckoutEnabled(), false);
  const eligibility = await new EligibilityService().evaluate("stripe", "GBP", [], 0);
  assert.equal(eligibility.eligible, false);
  assert.deepEqual(eligibility.reasons, ["checkout_temporarily_disabled"]);

  const app = express();
  let nextCalls = 0;
  app.post("/checkout", requireCheckoutEnabled, (_req, res) => {
    nextCalls++;
    res.status(201).json({ created: true });
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/checkout`, { method: "POST" });
    assert.equal(response.status, 503);
    assert.equal((await response.json() as { code: string }).code, "checkout_temporarily_disabled");
    assert.equal(nextCalls, 0);

    process.env.CHECKOUT_ENABLED = "true";
    assert.equal(isCheckoutEnabled(), true);
    const enabled = await fetch(`http://127.0.0.1:${address.port}/checkout`, { method: "POST" });
    assert.equal(enabled.status, 201);
    assert.equal(nextCalls, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (previous === undefined) delete process.env.CHECKOUT_ENABLED;
    else process.env.CHECKOUT_ENABLED = previous;
  }
});
