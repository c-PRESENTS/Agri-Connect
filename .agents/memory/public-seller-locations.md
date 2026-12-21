---
name: Public seller locations
description: Privacy contract for marketplace location display and distance search.
---

Marketplace maps and public product payloads must use only a seller's explicitly enabled public business location at city or region precision. Never fall back to `users.latitude`, `users.longitude`, or `users.location` for a public seller pin. Keep a seller's business/farm/warehouse pin separate from their private profile location, and use approved seller-region assignments for fulfilment coverage.

**Why:** Profile coordinates may represent a home address, and publishing them without the seller's explicit choice would expose private location data.

**How to apply:** When adding map, seller onboarding, marketplace search, or regional fulfilment features, read public coordinates only from the seller business profile after checking visibility; hide locations by default and exclude unlocated sellers from radius filters while retaining them in worldwide discovery.
