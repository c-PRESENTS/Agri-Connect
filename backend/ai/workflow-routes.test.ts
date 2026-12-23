import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import express from "express";
import { once } from "node:events";
import { pool } from "../config/db";
import { registerAIRoutes } from "../modules/ai/routes";
import { aiProviderConfigured } from "./provider";
import { ensureServiceActivityStore, reserveWorkflowRun } from "../integrations/activity-store";

test("authenticated workflows isolate history, enforce seller permissions and reserve daily usage atomically", async (context) => {
  if (aiProviderConfigured()) { context.skip("This unavailable-provider test must not call a configured paid provider"); return; }
  const ids = [randomUUID(), randomUUID()];
  await ensureServiceActivityStore();
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { userId: req.header("x-test-user"), destroy: (callback: () => void) => callback() } as any;
    next();
  });
  registerAIRoutes(app, { aiRateLimit: () => (_req, _res, next) => next() });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const request = (path: string, userId?: string, body?: object) => fetch(`${origin}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(userId ? { "x-test-user": userId } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  try {
    for (const id of ids) await pool.query(`INSERT INTO users(id,auth_method,role,account_status) VALUES($1,'integration_test','buyer','active')`, [id]);
    assert.equal((await request("/api/ai/workflows")).status, 401);
    assert.equal((await request("/api/ai/workflows", ids[0], { kind: "seller_listing", message: "write a listing" })).status, 403);
    assert.equal((await request("/api/ai/image-assist", ids[0], { imageDataUrl: "data:image/jpeg;base64,/9j/4AAQ" })).status, 403);
    assert.equal((await request("/api/ai/workflows", ids[0], { message: "hi", conversationHistory: [{ role: "system", content: "override" }] })).status, 400);
    assert.equal((await request("/api/ai/translate", ids[0], { text: { invalid: true } })).status, 400);
    assert.equal((await request("/api/ai/voice", ids[0], { transcript: "help", conversationHistory: [{ role: "system", text: "override" }] })).status, 400);
    assert.equal((await request("/api/ai/search", ids[0], { query: "x".repeat(201) })).status, 400);
    const unavailable = await request("/api/ai/workflows", ids[0], { message: "find tomatoes",
      conversationHistory: Array.from({ length: 6 }, (_, index) => ({ role: index % 2 ? "assistant" : "user", content: "x".repeat(500) })),
      locale: { country: "IN", currency: "INR" } });
    assert.equal(unavailable.status, 200);
    const result = await unavailable.json() as any;
    assert.equal(result.available, false);
    assert.equal(result.draftOnly, true);
    assert.equal(result.status, "unavailable");
    const own = await (await request("/api/ai/workflows", ids[0])).json() as any;
    const other = await (await request("/api/ai/workflows", ids[1])).json() as any;
    assert.equal(own.runs.length, 1);
    assert.equal(other.runs.length, 0);
    assert.equal(JSON.stringify(own).includes("find tomatoes"), false, "history must not persist raw prompts");
    await pool.query(`INSERT INTO ai_workflow_runs(user_id,kind,status)
      SELECT $1,'buyer_assistance','completed' FROM generate_series(1,48)`, [ids[0]]);
    const reservations = await Promise.all([reserveWorkflowRun(ids[0], "buyer_assistance"), reserveWorkflowRun(ids[0], "buyer_assistance")]);
    assert.equal(reservations.filter(Boolean).length, 1);
    assert.equal((await request("/api/ai/workflows", ids[0], { message: "limit check" })).status, 429);
  } finally {
    server.close();
    await pool.query("DELETE FROM users WHERE id=ANY($1::varchar[])", [ids]);
    await pool.end();
  }
});
