import { getShippingProviderCoverage } from "../shipping/quote-engine";
import { pool } from "../config/db";
import { resolveTaxPolicy } from "../tax/jurisdiction-policy";

export interface OrganisationDashboardFilters {
  country?: string;
  regionId?: string;
  currency?: string;
  language?: string;
  timezone?: string;
  provider?: string;
}

export function filterAssignedOrganisationRegions<T extends Record<string, any>>(
  assignedRegions: T[],
  filters: Pick<OrganisationDashboardFilters, "country" | "regionId" | "language" | "timezone">,
): T[] {
  return assignedRegions.filter((region) =>
    (!filters.country || region.countryCode === filters.country.toUpperCase())
    && (!filters.regionId || region.id === filters.regionId)
    && (!filters.language || region.language === filters.language)
    && (!filters.timezone || region.timezone === filters.timezone),
  );
}

export function isAssignedOrganisationRegion(regionId: string, assignedRegions: Array<{ id: string }>): boolean {
  return assignedRegions.some((region) => region.id === regionId);
}

export async function getOrganisationControlCentreOverview(input: {
  organisationId: string;
  assignedRegions: Array<Record<string, any>>;
  filters: OrganisationDashboardFilters;
}) {
  const { organisationId, filters } = input;
  const assignedRegions = input.assignedRegions;
  const filteredRegions = filterAssignedOrganisationRegions(assignedRegions, filters);
  const regionIds = filteredRegions.map((region) => String(region.id));
  const common = [organisationId, regionIds];
  const currencyClause = filters.currency ? " AND o.currency=$3" : "";
  const params = filters.currency ? [...common, filters.currency.toUpperCase()] : common;

  const [metrics, currencies, currencyOptions, orderStatuses, paymentStatuses, taxStatuses, activity, providerRows] = await Promise.all([
    pool.query(
      `WITH scoped_sellers AS (
         SELECT DISTINCT sra.seller_id
         FROM seller_region_assignments sra
         JOIN users seller ON seller.id=sra.seller_id AND seller.auth_method IS DISTINCT FROM 'catalog_seed'
         WHERE sra.organisation_id=$1 AND sra.region_id=ANY($2::varchar[])
           AND sra.status='active' AND sra.can_publish=true
       ), scoped_orders AS (
         SELECT DISTINCT o.id,o.buyer_id,o.status,o.payment_status,o.tax_status,o.currency,o.total_minor,o.updated_at
         FROM commerce_orders o
         WHERE EXISTS (
           SELECT 1 FROM commerce_order_items oi
           JOIN commerce_products p ON p.id=oi.product_id
           JOIN seller_region_assignments sra ON sra.seller_id=oi.seller_id AND sra.region_id=p.region_id
           WHERE oi.order_id=o.id AND sra.organisation_id=$1 AND p.region_id=ANY($2::varchar[])
         )${currencyClause}
       )
       SELECT
         (SELECT count(*)::int FROM scoped_sellers) AS sellers,
         (SELECT count(DISTINCT p.id)::int FROM commerce_products p
           JOIN seller_region_assignments sra ON sra.seller_id=p.farmer_id AND sra.region_id=p.region_id
           JOIN users seller ON seller.id=p.farmer_id AND seller.auth_method IS DISTINCT FROM 'catalog_seed'
          WHERE sra.organisation_id=$1 AND sra.status='active' AND sra.can_publish=true AND p.region_id=ANY($2::varchar[])) AS products,
         (SELECT count(*)::int FROM scoped_sellers ss
           JOIN seller_verification_cases svc ON svc.seller_id=ss.seller_id
          WHERE svc.status='verified' AND (svc.expires_at IS NULL OR svc.expires_at>now())) AS verifiedSellers,
         (SELECT count(*)::int FROM scoped_sellers ss
           LEFT JOIN seller_verification_cases svc ON svc.seller_id=ss.seller_id
          WHERE COALESCE(svc.status,'not_started') IN ('not_started','in_progress','pending_review','needs_information')) AS pendingVerification,
         (SELECT count(DISTINCT buyer_id)::int FROM scoped_orders) AS buyers,
         (SELECT count(*)::int FROM scoped_orders) AS orders,
         (SELECT count(*)::int FROM scoped_orders WHERE status IN ('shipped','delivered')) AS shippedOrDelivered,
         (SELECT count(*)::int FROM scoped_orders WHERE status='delivered') AS delivered,
         (SELECT count(*)::int FROM scoped_orders WHERE payment_status='paid') AS paidOrders,
         (SELECT count(*)::int FROM scoped_orders WHERE payment_status IN ('pending','processing','requires_action')) AS paymentAttention`,
      params,
    ),
    pool.query(
      `SELECT currency,count(*)::int AS order_count,COALESCE(sum(total_minor),0)::text AS total_minor
       FROM commerce_orders o
       WHERE EXISTS (
         SELECT 1 FROM commerce_order_items oi
         JOIN commerce_products p ON p.id=oi.product_id
         JOIN seller_region_assignments sra ON sra.seller_id=oi.seller_id AND sra.region_id=p.region_id
         WHERE oi.order_id=o.id AND sra.organisation_id=$1 AND p.region_id=ANY($2::varchar[])
       )${currencyClause}
       GROUP BY currency ORDER BY currency`,
      params,
    ),
    pool.query(
      `SELECT currency FROM (
         SELECT DISTINCT o.currency FROM commerce_orders o
         WHERE EXISTS (
           SELECT 1 FROM commerce_order_items oi
           JOIN commerce_products p ON p.id=oi.product_id
           JOIN seller_region_assignments sra ON sra.seller_id=oi.seller_id AND sra.region_id=p.region_id
           WHERE oi.order_id=o.id AND sra.organisation_id=$1 AND p.region_id=ANY($2::varchar[])
         )
         UNION
         SELECT DISTINCT p.currency FROM commerce_products p
         JOIN seller_region_assignments sra ON sra.seller_id=p.farmer_id AND sra.region_id=p.region_id
         WHERE sra.organisation_id=$1 AND sra.status='active' AND sra.can_publish=true AND p.region_id=ANY($2::varchar[])
       ) currencies ORDER BY currency`,
      common,
    ),
    pool.query(
      `SELECT o.status,count(DISTINCT o.id)::int AS count
       FROM commerce_orders o
       WHERE EXISTS (
         SELECT 1 FROM commerce_order_items oi
         JOIN commerce_products p ON p.id=oi.product_id
         JOIN seller_region_assignments sra ON sra.seller_id=oi.seller_id AND sra.region_id=p.region_id
         WHERE oi.order_id=o.id AND sra.organisation_id=$1 AND p.region_id=ANY($2::varchar[])
       )${currencyClause}
       GROUP BY o.status ORDER BY o.status`,
      params,
    ),
    pool.query(
      `SELECT o.payment_status AS status,count(DISTINCT o.id)::int AS count
       FROM commerce_orders o
       WHERE EXISTS (
         SELECT 1 FROM commerce_order_items oi
         JOIN commerce_products p ON p.id=oi.product_id
         JOIN seller_region_assignments sra ON sra.seller_id=oi.seller_id AND sra.region_id=p.region_id
         WHERE oi.order_id=o.id AND sra.organisation_id=$1 AND p.region_id=ANY($2::varchar[])
       )${currencyClause}
       GROUP BY o.payment_status ORDER BY o.payment_status`,
      params,
    ),
    pool.query(
      `SELECT COALESCE(o.tax_status,'unassigned') AS status,count(DISTINCT o.id)::int AS count
       FROM commerce_orders o
       WHERE EXISTS (
         SELECT 1 FROM commerce_order_items oi
         JOIN commerce_products p ON p.id=oi.product_id
         JOIN seller_region_assignments sra ON sra.seller_id=oi.seller_id AND sra.region_id=p.region_id
         WHERE oi.order_id=o.id AND sra.organisation_id=$1 AND p.region_id=ANY($2::varchar[])
       )${currencyClause}
       GROUP BY COALESCE(o.tax_status,'unassigned') ORDER BY status`,
      params,
    ),
    pool.query(
      `SELECT * FROM (
         SELECT 'listing' AS kind,p.id,p.name AS label,p.moderation_status AS status,p.updated_at AS occurred_at,
                'commerce_products' AS source,p.currency
         FROM commerce_products p
         JOIN seller_region_assignments sra ON sra.seller_id=p.farmer_id AND sra.region_id=p.region_id
         WHERE sra.organisation_id=$1 AND sra.status='active' AND sra.can_publish=true AND p.region_id=ANY($2::varchar[])
         UNION ALL
         SELECT 'verification',svc.id,u.name AS label,
                CASE WHEN svc.status='verified' AND svc.expires_at IS NOT NULL AND svc.expires_at<=now() THEN 'expired' ELSE svc.status END,
                svc.updated_at,
                'seller_verification_cases',NULL::varchar
         FROM seller_verification_cases svc
         JOIN users u ON u.id=svc.seller_id
         JOIN seller_region_assignments sra ON sra.seller_id=svc.seller_id
         WHERE sra.organisation_id=$1 AND sra.region_id=ANY($2::varchar[])
         UNION ALL
         SELECT 'order',o.id,o.order_number,o.status,o.updated_at,'commerce_orders',o.currency
         FROM commerce_orders o
         WHERE EXISTS (
           SELECT 1 FROM commerce_order_items oi
           JOIN commerce_products p ON p.id=oi.product_id
           JOIN seller_region_assignments sra ON sra.seller_id=oi.seller_id AND sra.region_id=p.region_id
           WHERE oi.order_id=o.id AND sra.organisation_id=$1 AND p.region_id=ANY($2::varchar[])
         )
       ) activity
       WHERE ($3::varchar IS NULL OR activity.currency=$3)
       ORDER BY occurred_at DESC LIMIT 30`,
      [organisationId, regionIds, filters.currency?.toUpperCase() ?? null],
    ),
    pool.query(
      `SELECT provider,status,configuration->'supportedBuyerCountries' AS "supportedBuyerCountries",
              configuration->'supportedSellerCountries' AS "supportedSellerCountries",
              configuration->'supportedCurrencies' AS "supportedCurrencies",
              configuration->'supportedPaymentMethods' AS "supportedPaymentMethods",
              configuration->'countryCoverageApproved' AS "countryCoverageApproved",
              configuration->'crossBorderApproved' AS "crossBorderApproved",
              configuration->>'coverageVerifiedAt' AS "coverageVerifiedAt",
              updated_at AS "updatedAt"
       FROM payment_provider_configs ORDER BY provider`,
    ),
  ]);

  const paymentRows = providerRows.rows as Array<Record<string, any>>;
  const payments = paymentRows.map((row) => {
    const verifiedAt = row.coverageVerifiedAt ? new Date(row.coverageVerifiedAt) : null;
    const current = Boolean(verifiedAt && !Number.isNaN(verifiedAt.valueOf())
      && verifiedAt <= new Date()
      && verifiedAt > new Date(Date.now() - 365 * 24 * 60 * 60 * 1000));
    const approved = row.countryCoverageApproved === true && current && row.status === "active";
    return {
      provider: String(row.provider),
      status: approved ? "verified" : row.status === "active" ? "coverage_unverified" : String(row.status),
      supportedBuyerCountries: row.supportedBuyerCountries ?? [],
      supportedSellerCountries: row.supportedSellerCountries ?? [],
      supportedCurrencies: row.supportedCurrencies ?? [],
      supportedPaymentMethods: row.supportedPaymentMethods ?? [],
      crossBorderApproved: row.crossBorderApproved === true,
      coverageVerifiedAt: verifiedAt?.toISOString() ?? null,
      updatedAt: new Date(row.updatedAt).toISOString(),
      source: "payment_provider_configs",
    };
  }).filter((provider) => !filters.provider || provider.provider === filters.provider);
  const taxCoverage = filteredRegions
    .filter((region, index, all) => all.findIndex((item) => item.countryCode === region.countryCode) === index)
    .map((region) => {
      const result = resolveTaxPolicy({
        sellerCountries: [String(region.countryCode)],
        destinationCountry: String(region.countryCode),
        productCategories: [],
        transactionType: "goods",
      }, "GBP", BigInt(0));
      return {
        country: String(region.countryCode),
        status: result.supported ? "legacy_rule_only" : "unsupported",
        reason: result.supported ? result.snapshot.basis : result.reason,
        source: result.supported ? result.snapshot.source : "no_approved_rule",
      };
    });
  const versions = filteredRegions.map((region) => String(region.dataVersion ?? ""));
  const hasMissingRegionVersion = versions.some((value) => !value);
  const oldestVersion = versions.filter(Boolean).sort()[0];
  const versionMatch = oldestVersion?.match(/^(\d{4})-(\d{2})$/);
  const regionDataStale = filteredRegions.length > 0 && (!versionMatch
    || Number(versionMatch[1]) < new Date().getUTCFullYear() - 1
    || (Number(versionMatch[1]) === new Date().getUTCFullYear() - 1 && Number(versionMatch[2]) < new Date().getUTCMonth() + 1));

  const summary = metrics.rows[0] ?? {};
  return {
    organisationId,
    regions: filteredRegions,
    filters: {
      country: filters.country?.toUpperCase() ?? null,
      regionId: filters.regionId ?? null,
      currency: filters.currency?.toUpperCase() ?? null,
      language: filters.language ?? null,
      timezone: filters.timezone ?? null,
      provider: filters.provider ?? null,
    },
    availableFilters: {
      countries: Array.from(new Set(assignedRegions.map((region) => String(region.countryCode)))).sort(),
      regions: assignedRegions,
      currencies: currencyOptions.rows.map((row: Record<string, unknown>) => String(row.currency)),
      languages: Array.from(new Set(assignedRegions.map((region) => region.language).filter(Boolean))),
      timezones: Array.from(new Set(assignedRegions.map((region) => region.timezone).filter(Boolean))),
      shippingProviders: getShippingProviderCoverage(),
      paymentProviders: paymentRows.map((row) => String(row.provider)),
    },
    summary: {
      sellers: Number(summary.sellers ?? 0),
      products: Number(summary.products ?? 0),
      verifiedSellers: Number(summary.verifiedSellers ?? 0),
      pendingVerification: Number(summary.pendingVerification ?? 0),
      buyers: Number(summary.buyers ?? 0),
      orders: Number(summary.orders ?? 0),
      shippedOrDelivered: Number(summary.shippedOrDelivered ?? 0),
      delivered: Number(summary.delivered ?? 0),
      paidOrders: Number(summary.paidOrders ?? 0),
      paymentAttention: Number(summary.paymentAttention ?? 0),
    },
    orderValues: currencies.rows.map((row: Record<string, unknown>) => ({
      currency: String(row.currency),
      orderCount: Number(row.order_count ?? 0),
      totalMinor: String(row.total_minor ?? "0"),
    })),
    orderStatuses: orderStatuses.rows,
    paymentStatuses: paymentStatuses.rows,
    taxStatuses: taxStatuses.rows,
    providers: payments,
    taxCoverage,
    shippingProviders: getShippingProviderCoverage().filter((provider) =>
      !filters.provider || provider.provider === filters.provider,
    ),
    activity: activity.rows.map((row: Record<string, unknown>) => ({
      kind: String(row.kind),
      id: String(row.id),
      label: String(row.label ?? row.id),
      status: String(row.status ?? "unknown"),
      occurredAt: new Date(String(row.occurred_at)).toISOString(),
      source: String(row.source),
      currency: row.currency ? String(row.currency) : null,
    })),
    sourceStatuses: [
      { source: "seller_region_assignments", status: assignedRegions.length ? "available" : "no_assigned_regions" },
      { source: "market_regions", status: !filteredRegions.length ? "no_region_selected" : hasMissingRegionVersion ? "missing_version" : regionDataStale ? "stale" : "available" },
      { source: "commerce_products", status: regionIds.length ? "available" : "no_region_selected" },
      { source: "commerce_orders", status: regionIds.length ? "available" : "no_region_selected" },
      { source: "seller_verification_cases", status: regionIds.length ? "available" : "no_region_selected" },
      { source: "payment_provider_configs", status: providerRows.rowCount ? "available" : "not_configured" },
      { source: "carrier_capabilities", status: getShippingProviderCoverage().some((provider) => provider.status === "active") ? "available" : "no_live_provider" },
    ],
    generatedAt: new Date().toISOString(),
  };
}
