import type { NextFunction, Request, Response } from "express";

export function isCheckoutEnabled(): boolean {
  return process.env.CHECKOUT_ENABLED === "true";
}

export function checkoutUnavailableResponse() {
  return {
    error: "Checkout is temporarily unavailable. You can keep browsing and save items in your cart.",
    code: "checkout_temporarily_disabled",
  };
}

export function requireCheckoutEnabled(_req: Request, res: Response, next: NextFunction): void {
  if (!isCheckoutEnabled()) {
    res.status(503).json(checkoutUnavailableResponse());
    return;
  }
  next();
}
