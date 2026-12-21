import { aiProviderConfigured } from "../ai/provider";
import { inspectStripeConnection } from "../payments/stripe-connection";
import { getConfiguredStripeSecretKey, hasStripeWebhookSecret } from "../payments/stripe";
import { hasApprovedNotificationTestRecipients, inspectEmailConnection } from "../notifications/delivery";
import { listAdapters } from "../shipping/adapters";
import { pool } from "../config/db";
import { ensureServiceActivityStore } from "./activity-store";

type ServiceStatus = "unconfigured" | "connected" | "test-only" | "degraded" | "live";
export type ServiceReadiness = {
  id: string; name: string; status: ServiceStatus; configured: boolean;
  connectionVerified: boolean; workflowReady: boolean; reasons: string[]; checkedAt: string;
};

export async function getServiceReadiness() {
  await ensureServiceActivityStore();
  const checkedAt = new Date().toISOString();
  const [stripe, email, aiEvidence] = await Promise.all([
    inspectStripeConnection(), inspectEmailConnection(),
    pool.query(`SELECT max(completed_at) AS "lastSuccess" FROM ai_workflow_runs
      WHERE status='completed' AND kind IN ('buyer_assistance','seller_listing','support_triage','image_assist')
        AND completed_at>now()-interval '24 hours'`),
  ]);
  const aiVerified = aiProviderConfigured() && Boolean(aiEvidence.rows[0]?.lastSuccess);
  const entry = (id: string, name: string, configured: boolean, verified: boolean, reasons: string[],
    status?: ServiceStatus, timestamp = checkedAt): ServiceReadiness => ({
    id, name, configured, connectionVerified: verified, workflowReady: false,
    status: status ?? (configured ? "connected" : "unconfigured"), reasons, checkedAt: timestamp,
  });
  const services: ServiceReadiness[] = [
    entry("ai", "AI assistance", aiProviderConfigured(), aiVerified, [
      aiVerified ? "A workflow succeeded within the last 24 hours" : aiProviderConfigured() ? "Provider configured; successful request not yet verified" : "AI provider authorization required",
      "Draft-only assistance; no purchases, sends, or administrative actions",
    ], aiVerified ? "live" : undefined),
    entry("stripe", "Stripe payments", stripe.connected || Boolean(getConfiguredStripeSecretKey()), stripe.connected, [
      ...(stripe.connected ? [stripe.testMode ? "Sandbox account verified" : "Connected account is live; connector writes are blocked"] : ["Account connection could not be verified"]),
      ...(!hasStripeWebhookSecret() ? ["Webhook signing secret required"] : []),
      "Checkout also requires approved seller, country, currency, tax and payment configuration",
    ], stripe.connected ? stripe.testMode ? "test-only" : "degraded" : getConfiguredStripeSecretKey() ? "connected" : "unconfigured", stripe.checkedAt),
    entry("email", "SendGrid email", email.configured || Boolean(process.env.SENDGRID_API_KEY), email.configured, [
      ...(!email.configured ? ["SendGrid connection required"] : []),
      ...(!email.verifiedSender ? ["Verified sender address required"] : []),
      ...(!hasApprovedNotificationTestRecipients() ? ["Approved test recipient required"] : []),
      ...(process.env.NOTIFICATIONS_ENABLED !== "true" ? ["Outbound notifications are disabled"] : []),
      "Accepted by provider is not confirmed delivery",
    ], email.configured && email.verifiedSender && hasApprovedNotificationTestRecipients() && process.env.NOTIFICATIONS_ENABLED === "true" ? "connected" : email.configured ? "degraded" : "unconfigured", email.checkedAt),
    entry("whatsapp", "WhatsApp messages", Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID), false,
      ["Requires authorized account, explicit opt-in and a recent inbound WhatsApp conversation or approved template"]),
  ];
  services[0].workflowReady = aiVerified;
  const emailEntry = services.find((service) => service.id === "email")!;
  emailEntry.workflowReady = email.verifiedSender
    && hasApprovedNotificationTestRecipients()
    && process.env.NOTIFICATIONS_ENABLED === "true";
  for (const adapter of listAdapters()) services.push(entry(adapter.name, adapter.name === "dpd" ? "DPD delivery" : "Royal Mail delivery",
    adapter.live, false, [adapter.live ? "Credentials present; account booking and tracking not verified" : "Carrier account authorization required",
      "Country, service and product restrictions remain enforced"]));
  return { checkedAt, services };
}
