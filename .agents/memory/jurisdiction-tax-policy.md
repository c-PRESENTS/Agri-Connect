---
name: Jurisdiction tax policy
description: Safe default for seller verification and tax behavior when no jurisdiction rules are approved.
---

Do not generalize UK seller requirements to other countries or infer tax rates, legal classifications, or marketplace tax responsibility. Return an explicit unsupported result when a seller jurisdiction or delivery destination has no approved configuration. Preserve the existing UK checkout as a separately versioned legacy treatment with no additional tax line, a null rate, and unassigned responsibility.

**Why:** The app has no approved country-by-country tax policy or external verifier configuration; guessed rates or responsibility statements could mislead sellers and buyers.

**How to apply:** Before enabling a jurisdiction, add its requirements and accepted evidence by business type, and add tax rules with an approved source, scope, responsibility, and effective dates. Keep order snapshots auditable and do not activate external verification providers without approval.
