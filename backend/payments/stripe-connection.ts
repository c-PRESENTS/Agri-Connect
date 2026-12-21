import { ReplitConnectors } from "@replit/connectors-sdk";

let observation: { connected: boolean; testMode: boolean; checkedAt: string } | null = null;
const connectors = new ReplitConnectors();

/** Read-only account probe. Never expose account details or credentials. */
export async function inspectStripeConnection(force = false) {
  if (!force && observation && Date.now() - Date.parse(observation.checkedAt) < 60_000) return observation;
  try {
    const response = await connectors.proxy("stripe", "/v1/balance", { method: "GET", signal: AbortSignal.timeout(8000) });
    const balance = response.ok ? await response.json() as { livemode?: boolean } : null;
    observation = {
      connected: Boolean(response.ok && typeof balance?.livemode === "boolean"),
      testMode: response.ok && balance?.livemode === false,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    observation = { connected: false, testMode: false, checkedAt: new Date().toISOString() };
  }
  return observation;
}

export function connectorStripeTestMode(): boolean {
  return Boolean(observation?.connected && observation.testMode
    && Date.now() - Date.parse(observation.checkedAt) < 60_000);
}

/** Stripe SDK transport: authorization is injected by Replit, never fetched as a secret. */
export const stripeConnectorFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.origin !== "https://api.stripe.com") throw new Error("Unexpected Stripe API origin");
  const method = (init?.method ?? "GET").toUpperCase();
  if (!["GET", "HEAD"].includes(method)) {
    const state = await inspectStripeConnection();
    if (!state.connected || !state.testMode) throw new Error("Stripe connector writes require a verified sandbox account");
  }
  const headers = new Headers(init?.headers);
  headers.delete("authorization");
  return connectors.proxy("stripe", `${url.pathname}${url.search}`, {
    method,
    headers: Object.fromEntries(headers.entries()),
    ...(init?.body ? { body: init.body as string } : {}),
    signal: AbortSignal.timeout(15_000),
  });
};
