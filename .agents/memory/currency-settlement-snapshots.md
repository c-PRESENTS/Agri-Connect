---
name: Currency settlement snapshots
description: Currency handling contract for product display, quotes, payments, and refunds.
---

Keep listing prices in the seller's source ISO 4217 currency. Convert only from a fresh exchange-rate provider snapshot; mark storefront conversions as estimates and show the source currency when rates are stale or missing. Checkout must snapshot original minor amounts, converted minor amounts, rate source, provider timestamp, and currency precision, then keep the configured provider-supported settlement currency fixed through payment, refunds, and seller allocations.

**Why:** A buyer's local display preference is not authorization to change what a payment provider will charge or settle.

**How to apply:** When changing checkout, order, refund, or payout flows, use the quote's immutable settlement currency and recorded FX snapshot. Keep display conversion separate from the amount submitted to a provider; reject missing or stale rates for cross-currency quotes.
