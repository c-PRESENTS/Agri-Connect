---
name: Organization administrator access
description: The approved access model for organization accounts that need platform-wide data access.
---

Only the single account explicitly configured as the platform owner may receive platform-wide access. Organization application approval creates an organization-scoped membership only; organization staff do not inherit global access.

**Why:** the user explicitly chose that only their account may make platform-wide changes.

**How to apply:** preserve Replit OIDC identity linking and require exactly one server-configured owner identity for global permissions. Use active organization memberships and organization-scoped roles for staff access; never infer administrative access from login claims or an organization email domain.
