---
name: Provider country coverage
description: Shipping and payment capability rules for supported country routes.
---

Expose a shipping option only when an active adapter explicitly covers the origin, destination, service, currency, and product restrictions, and the seller has an active fulfilment assignment for the destination. Treat locally calculated rate-card amounts as indicative, not provider-confirmed prices. Real payment providers need current, explicit buyer-country, seller-payout-country, method, and currency approval; preserve mock payments as non-production tests only. Never fabricate provider tracking after a failed or unavailable booking.

**Why:** Provider integrations and contracts vary by route; broad labels such as “worldwide” or a generated tracking number do not prove coverage.

**How to apply:** When adding routes or payment methods, require current provider capability evidence and fail closed when it is absent. Surface the reason through permission-gated operator views and retain booking failures without claiming carrier confirmation.
