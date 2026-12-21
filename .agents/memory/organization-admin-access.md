---
name: Organization administrator access
description: The approved access model for organization accounts that need platform-wide data access.
---

Only individually designated organization administrators should receive global platform data access. An organization application must be reviewed before access is granted; approval links the applicant to the approved organization and assigns the dedicated global administrator role. Other organization staff do not inherit global access.

**Why:** the user chose platform-wide data access for designated administrators, not for every active organization member.

**How to apply:** preserve Replit OIDC identity linking and use server-side approved memberships and role permissions for all organization and platform access. Never infer administrative access from login claims or an organization email domain.
