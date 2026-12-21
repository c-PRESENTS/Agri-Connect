import type { CartItem } from "@shared/schema";
import type { Money } from "./types";
import type { PaymentCurrency } from "./config";

export interface CheckoutPricing {
  subtotal: Money;
  tax: Money;
  shipping: Money;
  platformFee: Money;
  total: Money;
}

export class PricingService {
  quoteFromMinorAmounts(
    subtotalMinor: bigint,
    currency: PaymentCurrency,
    shippingMinor: bigint,
    platformFeeBps: number,
  ): CheckoutPricing {
    // MVP catalog prices are tax-inclusive; do not add a blanket tax rate.
    const taxMinor = BigInt(0);
    const platformFeeMinor = (subtotalMinor * BigInt(platformFeeBps)) / BigInt(10000);
    const money = (amountMinor: bigint): Money => ({ currency, amountMinor: amountMinor.toString() });
    return {
      subtotal: money(subtotalMinor),
      tax: money(taxMinor),
      shipping: money(shippingMinor),
      platformFee: money(platformFeeMinor),
      total: money(subtotalMinor + taxMinor + shippingMinor + platformFeeMinor),
    };
  }

  quote(
    items: CartItem[],
    currency: PaymentCurrency,
    shippingMinor: bigint,
    platformFeeBps: number,
  ): CheckoutPricing {
    const subtotalMinor = items.reduce(
      (sum, item) =>
        sum +
        BigInt(Math.round((item.unitPrice ?? item.product.price) * 100)) *
          BigInt(item.quantity),
      BigInt(0),
    );
    return this.quoteFromMinorAmounts(subtotalMinor, currency, shippingMinor, platformFeeBps);
  }
}

export const pricingService = new PricingService();
