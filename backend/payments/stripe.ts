import Stripe from "stripe";
import { connectorStripeTestMode, stripeConnectorFetch } from "./stripe-connection";

let cached: Stripe | null = null;

export function getConfiguredStripeSecretKey(): string | undefined {
  return (
    process.env.STRIPE_SECRET_KEY?.trim() ||
    process.env.STRIPE_PRIVATE_KEY?.trim() ||
    undefined
  );
}

export function hasStripeTestSecretKey(): boolean {
  return getConfiguredStripeSecretKey()?.startsWith("sk_test_") ?? connectorStripeTestMode();
}

export function getConfiguredStripeWebhookSecret(): string | undefined {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  return secret || undefined;
}

export function hasStripeWebhookSecret(): boolean {
  return getConfiguredStripeWebhookSecret()?.startsWith("whsec_") ?? false;
}

export function getStripe(): Stripe {
  if (cached) return cached;
  const key = getConfiguredStripeSecretKey();
  // The transport replaces SDK authorization with the connected account's auth.
  // This SDK-only marker is not a provider credential and never leaves this process.
  cached = key ? new Stripe(key) : new Stripe("replit-managed", {
    httpClient: Stripe.createFetchHttpClient(stripeConnectorFetch),
    maxNetworkRetries: 0,
    timeout: 15_000,
  });
  return cached;
}

export function getWebhookSecret(): string {
  const secret = getConfiguredStripeWebhookSecret();
  if (!secret) {
    throw new Error("STRIPE_WEBHOOK_SECRET is not set in environment");
  }
  if (!secret.startsWith("whsec_")) {
    throw new Error("STRIPE_WEBHOOK_SECRET must be a Stripe signing secret");
  }
  return secret;
}
