import { ReplitConnectors } from "@replit/connectors-sdk";
import { pool } from "../config/db";
import { ensureServiceActivityStore } from "../integrations/activity-store";

const connectors = new ReplitConnectors();
let emailObservation: { configured: boolean; verifiedSender: boolean; checkedAt: string } | undefined;

async function emailRequest(path: string, method: string, body?: object) {
  const key = process.env.SENDGRID_API_KEY;
  const options = { method, headers: { "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}) };
  if (key) return fetch(`https://api.sendgrid.com${path}`, {
    ...options, headers: { ...options.headers, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000),
  });
  return connectors.proxy("sendgrid", path, { ...options, signal: AbortSignal.timeout(8000) });
}

export async function inspectEmailConnection(force = false) {
  if (!force && emailObservation && Date.now() - Date.parse(emailObservation.checkedAt) < 60_000) return emailObservation;
  try {
    const response = await emailRequest("/v3/verified_senders", "GET");
    const payload = response.ok ? await response.json() as { results?: Array<{ from_email?: string; verified?: boolean }> } : {};
    emailObservation = { configured: response.ok,
      verifiedSender: Boolean(process.env.SENDGRID_FROM_EMAIL
        && payload.results?.some((sender) => sender.verified && sender.from_email === process.env.SENDGRID_FROM_EMAIL)),
      checkedAt: new Date().toISOString() };
  } catch {
    emailObservation = { configured: false, verifiedSender: false, checkedAt: new Date().toISOString() };
  }
  return emailObservation;
}

function approvedNotificationTestRecipients(): Set<string> {
  return new Set(
    (process.env.NOTIFICATIONS_APPROVED_TEST_RECIPIENTS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)),
  );
}

export function hasApprovedNotificationTestRecipients(): boolean {
  return approvedNotificationTestRecipients().size > 0;
}

export function isApprovedNotificationTestRecipient(email: string): boolean {
  return approvedNotificationTestRecipients().has(email.trim().toLowerCase());
}

export function isWhatsappSessionAllowed(policy?: { optedIn: boolean; lastInboundAt: string }, now = Date.now()) {
  const timestamp = policy ? Date.parse(policy.lastInboundAt) : NaN;
  return Boolean(policy?.optedIn && Number.isFinite(timestamp) && timestamp <= now && now - timestamp < 24 * 60 * 60 * 1000);
}

type DeliveryResult = { channel: "email" | "whatsapp"; status: "accepted" | "failed" | "skipped"; reason: string };
export async function deliverNotification(input: {
  to: { email?: string; whatsapp?: string }; subject: string; body: string; shortBody?: string;
  whatsappPolicy?: { optedIn: boolean; lastInboundAt: string };
}) {
  await ensureServiceActivityStore();
  const attempts: DeliveryResult[] = [];
  for (const channel of ["email", "whatsapp"] as const) {
    if (!input.to[channel]) continue;
    const started = await pool.query(`INSERT INTO notification_delivery_attempts(channel,status)
      VALUES($1,'pending') RETURNING id`, [channel]);
    let result: DeliveryResult = { channel, status: "skipped", reason: "notifications_not_enabled" };
    if (process.env.NOTIFICATIONS_ENABLED === "true") {
      try {
        if (channel === "email") {
          const state = await inspectEmailConnection();
          if (!state.configured || !state.verifiedSender) {
            result.reason = "verified_email_sender_required";
          } else if (!isApprovedNotificationTestRecipient(input.to.email!)) {
            result.reason = "approved_test_recipient_required";
          } else {
            const response = await emailRequest("/v3/mail/send", "POST", {
              personalizations: [{ to: [{ email: input.to.email }] }],
              from: { email: process.env.SENDGRID_FROM_EMAIL, name: "AgriConnect" },
              subject: input.subject.slice(0, 200), content: [{ type: "text/plain", value: input.body }],
            });
            result = { channel, status: response.status === 202 ? "accepted" : "failed",
              reason: response.status === 202 ? "provider_accepted_not_delivery_confirmed" : "provider_rejected" };
          }
        } else if (!isWhatsappSessionAllowed(input.whatsappPolicy)) {
          result.reason = "consent_and_recent_inbound_message_required";
        } else if (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID || !process.env.WHATSAPP_API_VERSION) {
          result.reason = "whatsapp_configuration_required";
        } else {
          const response = await fetch(`https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
            method: "POST", headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
            body: JSON.stringify({ messaging_product: "whatsapp", to: input.to.whatsapp!.replace(/\D/g, ""),
              type: "text", text: { body: (input.shortBody || input.body).slice(0, 1024), preview_url: false } }),
            signal: AbortSignal.timeout(8000),
          });
          result = { channel, status: response.ok ? "accepted" : "failed",
            reason: response.ok ? "provider_accepted_not_delivery_confirmed" : "provider_rejected" };
        }
      } catch { result = { channel, status: "failed", reason: "provider_unavailable" }; }
    }
    await pool.query(`UPDATE notification_delivery_attempts SET status=$2,reason=$3,completed_at=now() WHERE id=$1`,
      [started.rows[0].id, result.status, result.reason]);
    attempts.push(result);
  }
  return { channels: attempts.filter((attempt) => attempt.status === "accepted").map((attempt) => attempt.channel), attempts };
}
