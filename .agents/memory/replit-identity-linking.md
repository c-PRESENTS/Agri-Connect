---
name: Replit identity linking
description: Rules for preserving AgriConnect records and authorization when authenticating through Replit OIDC.
---

Replit Auth is the application-wide login authority, but the existing AgriConnect user ID remains the owner of profiles, carts, seller data, student entitlements, and organisation memberships. On first sign-in, link a verified Replit email to that existing user instead of creating a duplicate. Never grant application roles from OIDC claims.

**Why:** Replacing local user IDs would orphan business data, while treating identity-provider claims as organisation authorization would bypass tenant-scoped RBAC.

**How to apply:** Resolve by bound Replit subject first, then by normalized verified email. Reject subject/email conflicts. Create a new local buyer or farmer only when no email match exists, and continue checking student entitlements and organisation permissions in their existing repositories.