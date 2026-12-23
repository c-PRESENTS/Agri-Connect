# Organization Control Centre staging matrix

Use this matrix against a dedicated staging database with real organization memberships, region assignments, provider configuration records, and test orders. Do not enable live payments, tax rules, or carrier booking as part of this test.

## Execution record

- Current workspace: local TypeScript checks, scoped-region tests, provider/tax contract tests, and an empty-scope PostgreSQL query smoke test passed.
- Authenticated staging execution: **not run**. This workspace does not provide the staging organization accounts or scenario data needed to verify membership isolation end to end.
- Production activation: **not approved or performed**.

## Access and audit checks

| Scenario | Setup and action | Expected result | Status |
| --- | --- | --- | --- |
| Organization member | Sign in as a user with an active membership and `dashboard.view`; open `/organisation/control-centre`. | Only that user's approved organizations and active assigned regions appear. | Staging pending |
| Membership revoked | Deactivate the membership, then reload the access and overview endpoints. | Access disappears; the old organization ID returns 403. | Staging pending |
| Region boundary | Request an overview for an unassigned region or country. | API returns 403 and no records for that region. | Local scope tests passed; staging pending |
| Permission boundary | Remove `dashboard.view` or `users.approve` and retry the corresponding page/action. | Dashboard data or review controls are unavailable; API rejects the action. | Staging pending |
| Platform owner | Sign in as the single configured owner and open global settings. | Owner can view global controls and perform only explicitly supported, audited changes. | Staging pending |
| Non-owner global access | Sign in as organization staff and call `/api/admin/global-operations/map` and its mutation route. | Requests are denied; organization membership cannot grant platform-wide access. | Staging pending |
| Assignment review audit | Approve or reject an assignment within an assigned organization region. | Change is scoped to that organization/region and an audit event records actor, membership, transition, and region. | Staging pending |

## Country and international data checks

| Scenario | Setup and action | Expected result | Status |
| --- | --- | --- | --- |
| UK | Add active GB regions, verified sellers, approved listings, orders, and GBP currency. | Counts and activity match source rows; only GB-assigned regions are shown; existing UK tax policy is labeled as legacy with no inferred rate. | Local tax contract passed; staging pending |
| India | Add active IN regions and records with INR data. | INR amounts remain separately labeled; unsupported tax/provider conditions are visible and do not inherit UK rules. | Local tax contract passed; staging pending |
| EU | Add a DE region and records. | DE region data is isolated; no EU tax or provider approval is inferred. | Local tax contract passed; staging pending |
| United States | Add a US region and records. | Country filter includes only assigned US data; no unsupported taxes or providers appear as active. | Local tax contract passed; staging pending |
| Canada | Add a CA region and records. | Country filter includes only assigned CA data; currencies remain source-coded and no unapproved tax rule appears. | Local tax contract passed; staging pending |
| Australia | Add an AU region and records. | Country filter includes only assigned AU data; no unsupported provider or tax path is represented as supported. | Local tax contract passed; staging pending |
| Cross-border discovery | Add regions and listings in different countries; attempt a local fulfilment route. | Discovery may be global, but checkout/shipping/payment capability is limited to explicitly approved country pairs, service, currency, and provider. | Local provider/tax contracts passed; staging pending |
| Location denied | Deny browser geolocation and load the marketplace. | No private coordinates are invented or exposed; manual country/region selection remains available. | Staging pending |
| Manual location | Select a country and assigned region without sharing device location. | The selected region drives filtering; no browser permission is required. | Staging pending |
| Local delivery unavailable | Use a seller with no active `can_fulfil` assignment for the destination. | Checkout shows no available delivery option and an explicit reason; no synthetic quote is offered. | Local shipping contract passed; staging pending |
| Provider/currency limitation | Remove current provider evidence or choose an unsupported currency/method. | Provider status is marked unverified/unavailable; payment or shipping selection is rejected without relabeling amounts. | Local provider tests passed; staging pending |
| Missing locale metadata | Leave language, timezone, or currency metadata absent from an assigned region. | UI displays “not configured”; filters do not invent defaults. | Staging pending |

For each staging run, record the commit, staging URL, tester role, scenario data IDs, timestamp, and pass/fail result here. A local contract test is not a substitute for role-based staging execution.
