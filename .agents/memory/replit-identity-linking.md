---
name: Replit identity linking
description: Rules for preserving AgriConnect records and authorization when authenticating through Replit OIDC.
---

Replit Auth is the application-wide login authority, but the existing AgriConnect user ID remains the owner of profiles, carts, seller data, student entitlements, and organisation memberships. On first sign-in, link a verified Replit email to that existing user instead of creating a duplicate. Never grant application roles from OIDC claims.

**Why:** Replacing local user IDs would orphan business data, while treating identity-provider claims as organisation authorization would bypass tenant-scoped RBAC.

**How to apply:** Resolve by bound Replit subject first, then by normalized verified email. Reject subject/email conflicts. Create a new local buyer or farmer only when no email match exists, and continue checking student entitlements and organisation permissions in their existing repositories.

Use one smart login page for every account type and route all legacy sign-in URLs to it. Anonymous users see only the general Login action. Show an icon-only Organisation Control Centre action after sign-in only when server-resolved RBAC reports access.

**Why:** Separate marketplace, student, and organisation login pages imply different identity systems and can expose an organisation entry point to unapproved users.

**How to apply:** Preserve return destinations through the unified login route, but never hardcode authorised emails in the frontend or infer organisation access from email domains.

Replit's ID token may not contain the complete email profile. When the token lacks the email or verification claim, retrieve the profile from Replit's OIDC UserInfo endpoint using the access token. Replit may omit `email_verified` there too; accept omission from the verified Replit issuer, but reject an explicit false value.

**Why:** Rejecting solely from incomplete ID-token claims causes valid Replit callbacks to be recorded as `IDENTITY_NOT_VERIFIED`.

**How to apply:** Trust email only after the signed Replit OIDC callback succeeds. Require a non-empty email, reject explicit false verification and subject/email conflicts, and never infer organisation authorization from OIDC claims.

When a verified Replit callback presents a subject already linked locally, that subject is authoritative even if the account email changed. When the subject is new but the verified email matches an existing local user, replace any stale Replit link on that same user; never create a second business profile.

**Why:** Replit subjects can differ from stale development or previous identity links, and rejecting that mismatch permanently locks the legitimate owner out despite a verified matching email.

**How to apply:** Check subject first, then verified normalized email. Re-link only the matched local user's Replit identity; preserve its AgriConnect ID, roles, memberships, profile, cart, and entitlements.