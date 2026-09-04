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