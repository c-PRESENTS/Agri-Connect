import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { test } from "node:test";
import express from "express";
import { registerOtpRoutes } from "./routes";
import { isSmsConfigured } from "./sms";
import { pool } from "../config/db";

test("unconfigured login-code delivery never returns a code or falsely reports it sent", async (context) => {
  if (isSmsConfigured()) { context.skip("Do not send a message through a configured SMS account"); return; }
  const phone = `+447700900${randomInt(100, 999)}`;
  const app = express();
  app.use(express.json());
  registerOtpRoutes(app);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    // Reserved fictional UK range; no user account and therefore no fallback email recipient.
    const existing = await pool.query("SELECT id FROM users WHERE phone=$1", [phone]);
    if (existing.rows.length) { context.skip("Fictional test number already exists"); return; }
    const response = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/auth/otp/send`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, email: "must-not-receive@example.invalid" }),
    });
    assert.equal(response.status, 503);
    const result = await response.json() as any;
    assert.equal(result.devCode, undefined);
    assert.match(result.message, /Replit sign-in/);
  } finally {
    server.close();
    await pool.query("DELETE FROM otp_codes WHERE phone=$1", [phone]);
    await pool.end();
  }
});
