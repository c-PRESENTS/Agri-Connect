export interface CountryCapabilityConfiguration {
  countryCoverageApproved?: unknown;
  coverageVerifiedAt?: unknown;
  supportedBuyerCountries?: unknown;
  supportedSellerCountries?: unknown;
  supportedCurrencies?: unknown;
  supportedPaymentMethods?: unknown;
  crossBorderApproved?: unknown;
}

export function isProviderCountryCapabilityApproved(input: {
  config: CountryCapabilityConfiguration;
  buyerCountry?: string;
  sellerCountry?: string;
  currency: string;
  paymentMethod: string;
  at?: Date;
}): boolean {
  const now = input.at ?? new Date();
  const verifiedAt = Date.parse(String(input.config.coverageVerifiedAt ?? ""));
  const fresh = Number.isFinite(verifiedAt)
    && verifiedAt <= now.getTime()
    && verifiedAt > now.getTime() - 365 * 24 * 60 * 60 * 1000;
  const includes = (value: unknown, expected: string) =>
    Array.isArray(value) && value.some((item) => typeof item === "string" && item.toUpperCase() === expected.toUpperCase());
  const buyerCountry = input.buyerCountry?.toUpperCase();
  const sellerCountry = input.sellerCountry?.toUpperCase();
  if (
    input.config.countryCoverageApproved !== true ||
    !fresh ||
    !buyerCountry ||
    !sellerCountry ||
    !includes(input.config.supportedBuyerCountries, buyerCountry) ||
    !includes(input.config.supportedSellerCountries, sellerCountry) ||
    !includes(input.config.supportedCurrencies, input.currency) ||
    !includes(input.config.supportedPaymentMethods, input.paymentMethod)
  ) return false;
  return buyerCountry === sellerCountry || input.config.crossBorderApproved === true;
}
