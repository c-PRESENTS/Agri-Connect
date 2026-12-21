export interface ExchangeRateSet {
  baseCurrency: string;
  rates: Record<string, number>;
  provider: string;
  providerUpdatedAt: string;
  fetchedAt: string;
}

export interface ConvertedMoneySnapshot {
  originalCurrency: string;
  originalAmountMinor: string;
  settlementCurrency: string;
  settlementAmountMinor: string;
  appliedRate: number;
  rateBaseCurrency: string;
  rateSource: string;
  rateTimestamp: string;
}

export function currencyMinorDigits(currency: string): number {
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`Unsupported ISO 4217 currency: ${currency}`);
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
  } catch {
    throw new Error(`Unsupported ISO 4217 currency: ${currency}`);
  }
}

export function toCurrencyMinor(amount: number, currency: string): bigint {
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Amount must be a non-negative finite number");
  return BigInt(Math.round(amount * 10 ** currencyMinorDigits(currency)));
}

export function currencyRate(
  sourceCurrency: string,
  targetCurrency: string,
  rates: Record<string, number>,
): number {
  const source = sourceCurrency.toUpperCase();
  const target = targetCurrency.toUpperCase();
  currencyMinorDigits(source);
  currencyMinorDigits(target);
  if (source === target) return 1;
  const sourceRate = source === "GBP" ? 1 : rates[source];
  const targetRate = target === "GBP" ? 1 : rates[target];
  if (!Number.isFinite(sourceRate) || sourceRate <= 0 || !Number.isFinite(targetRate) || targetRate <= 0) {
    throw new Error(`A verified exchange rate is unavailable for ${source} to ${target}`);
  }
  return targetRate / sourceRate;
}

export function convertCurrencyMinor(
  amountMinor: bigint,
  sourceCurrency: string,
  targetCurrency: string,
  rates: Record<string, number>,
): bigint {
  const source = sourceCurrency.toUpperCase();
  const target = targetCurrency.toUpperCase();
  const rate = currencyRate(source, target, rates);
  if (source === target) return amountMinor;
  const sourceScale = 10 ** currencyMinorDigits(source);
  const targetScale = 10 ** currencyMinorDigits(target);
  return BigInt(Math.round(Number(amountMinor) / sourceScale * rate * targetScale));
}

export function createMoneySnapshot(
  amountMinor: bigint,
  sourceCurrency: string,
  settlementCurrency: string,
  rates: Record<string, number>,
  rateSource: string,
  rateTimestamp: string,
): ConvertedMoneySnapshot {
  const source = sourceCurrency.toUpperCase();
  const settlement = settlementCurrency.toUpperCase();
  const appliedRate = currencyRate(source, settlement, rates);
  return {
    originalCurrency: source,
    originalAmountMinor: amountMinor.toString(),
    settlementCurrency: settlement,
    settlementAmountMinor: convertCurrencyMinor(amountMinor, source, settlement, rates).toString(),
    appliedRate,
    rateBaseCurrency: "GBP",
    rateSource: source === settlement ? "identity" : rateSource,
    rateTimestamp,
  };
}
