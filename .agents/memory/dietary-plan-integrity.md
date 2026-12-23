---
name: Dietary plan integrity
description: Safety and purchase-integrity rules for product-backed nutrition plans.
---

Dietary plan products must come only from the selected dietary category. Never fill missing ingredients with arbitrary products from another diet. Mark unavailable ingredients clearly instead.

**Why:** Cross-category substitutions can violate vegan, diabetic, allergy, or other health-sensitive requirements while still appearing compatible to the buyer.

**How to apply:** Validate every mapped product against the requested dietary category on both display and purchase paths.

Complete-day plan checkout must be all-or-nothing, and the displayed total must represent the exact product quantities added to the cart.

**Why:** Partial cart mutations or deduplicated repeated ingredients make the purchased basket differ from the plan and price the buyer approved.

**How to apply:** Aggregate quantities, include existing cart quantities in stock validation, validate the full request before writes, and roll back late failures.

The supplied Dietary-page screenshot is the visual acceptance baseline, not general inspiration. Preserve its compact desktop header, seller banner, five-row meal table, quarter-width nutrition and purchase rail, and bottom summary strip.

**Why:** A looser card-based interpretation was explicitly rejected even though it contained the requested data and functionality.

**How to apply:** Compare a rendered desktop screenshot against the reference before calling the page complete; prioritize matching composition, proportions, density, and information hierarchy while retaining real data.