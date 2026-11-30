export interface FormatOptions {
  /** ISO code. Default: Shopify.currency.active, then USD. */
  currency?: string;
  /** BCP 47 tag. Default: Shopify.locale, then the page language, then the browser's. */
  locale?: string;
}

export const currency = {
  /**
   * Format a Shopify price (an integer in hundredths of the currency, as cart.js returns) for display.
   * Decimal places follow the currency, so JPY shows none and BHD shows three.
   */
  format(cents: number, opts: FormatOptions = {}): string {
    if (typeof cents !== "number" || !Number.isFinite(cents)) throw new Error("swapkit: currency.format() needs a number of cents");
    const w = window as unknown as { Shopify?: { currency?: { active?: string }; locale?: string } };
    const code = (opts.currency ?? w.Shopify?.currency?.active ?? "USD").toUpperCase();
    const locale = opts.locale ?? w.Shopify?.locale ?? (document.documentElement.lang || undefined) ?? undefined;
    const amount = cents / 100;
    try {
      return new Intl.NumberFormat(locale || undefined, { style: "currency", currency: code }).format(amount);
    } catch {
      throw new Error(`swapkit: currency.format() could not format "${code}" for locale "${locale ?? "default"}"`);
    }
  },
};
