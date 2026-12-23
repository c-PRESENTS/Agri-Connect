export type TaxTransactionType = "goods" | "services";

export interface TaxJurisdictionInput {
  sellerCountries: string[];
  destinationCountry?: string | null;
  productCategories: string[];
  transactionType: TaxTransactionType;
  asOf?: Date;
}

export interface TaxSnapshot {
  status: "legacy_no_additional_tax";
  jurisdiction: string;
  ruleVersion: string;
  basis: string;
  rate: null;
  currency: string;
  amountMinor: string;
  responsibility: "unassigned";
  sellerCountries: string[];
  destinationCountry: string;
  productCategories: string[];
  transactionType: TaxTransactionType;
  effectiveFrom: string;
  source: string;
  calculatedAt: string;
}

export type TaxResolution =
  | { supported: true; snapshot: TaxSnapshot }
  | {
      supported: false;
      code: "tax_jurisdiction_required" | "unsupported_tax_jurisdiction";
      jurisdiction: string | null;
      reason: string;
    };

const legacyUkRule = {
  jurisdiction: "GB",
  ruleVersion: "gb-legacy-no-additional-tax-v1",
  effectiveFrom: "2020-01-01T00:00:00.000Z",
  source: "legacy_checkout_policy",
  basis: "Existing UK checkout adds no separate tax line; this is not a tax-rate determination.",
} as const;

export function resolveTaxPolicy(
  input: TaxJurisdictionInput,
  currency: string,
  amountMinor: bigint,
): TaxResolution {
  const destinationCountry = input.destinationCountry?.trim().toUpperCase();
  if (!destinationCountry || !/^[A-Z]{2}$/.test(destinationCountry)) {
    return {
      supported: false,
      code: "tax_jurisdiction_required",
      jurisdiction: null,
      reason: "A delivery country is required to determine whether an approved tax rule applies.",
    };
  }

  const asOf = input.asOf ?? new Date();
  if (
    destinationCountry !== legacyUkRule.jurisdiction ||
    input.transactionType !== "goods" ||
    asOf < new Date(legacyUkRule.effectiveFrom)
  ) {
    return {
      supported: false,
      code: "unsupported_tax_jurisdiction",
      jurisdiction: destinationCountry,
      reason: "No approved tax rule is configured for this destination and transaction.",
    };
  }

  return {
    supported: true,
    snapshot: {
      status: "legacy_no_additional_tax",
      jurisdiction: destinationCountry,
      ruleVersion: legacyUkRule.ruleVersion,
      basis: legacyUkRule.basis,
      rate: null,
      currency: currency.toUpperCase(),
      amountMinor: amountMinor.toString(),
      responsibility: "unassigned",
      sellerCountries: Array.from(new Set(input.sellerCountries.map((country) => country.toUpperCase()))).sort(),
      destinationCountry,
      productCategories: Array.from(new Set(input.productCategories)).sort(),
      transactionType: input.transactionType,
      effectiveFrom: legacyUkRule.effectiveFrom,
      source: legacyUkRule.source,
      calculatedAt: asOf.toISOString(),
    },
  };
}
