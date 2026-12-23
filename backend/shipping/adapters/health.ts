const failures = new Map<string, { message: string; occurredAt: string }>();

export function recordShippingProviderFailure(provider: string, error: unknown): void {
  failures.set(provider, {
    message: error instanceof Error ? error.message : "Provider request failed",
    occurredAt: new Date().toISOString(),
  });
}

export function recordShippingProviderSuccess(provider: string): void {
  failures.delete(provider);
}

export function getShippingProviderFailures() {
  return Array.from(failures.entries()).map(([provider, failure]) => ({ provider, ...failure }));
}
