export interface ProductVariant {
  id: number;
  title?: string;
  sku?: string;
  /** As the page provides it, usually cents. */
  price?: number;
  available?: boolean;
}

export interface Product {
  id: number;
  handle?: string;
  title?: string;
  vendor?: string;
  type?: string;
  variants: ProductVariant[];
}

type Raw = Record<string, unknown>;

const JSON_SELECTORS = [
  "script[type='application/json'][data-product-json]",
  "script[type='application/json'][id^='ProductJson']",
  "script[type='application/json'][id*='product-json' i]",
  "script[type='application/json'][data-product]",
];

function toNumber(v: unknown): number | undefined {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

function normalize(raw: unknown): Product | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Raw;
  const id = toNumber(r.id);
  if (id === undefined || !Array.isArray(r.variants)) return null;
  const variants: ProductVariant[] = [];
  for (const v of r.variants as Raw[]) {
    const vid = toNumber(v?.id);
    if (vid === undefined) continue;
    variants.push({
      id: vid,
      title: str(v.title) ?? str(v.public_title) ?? str(v.name),
      sku: str(v.sku),
      price: toNumber(v.price),
      available: typeof v.available === "boolean" ? v.available : undefined,
    });
  }
  return { id, handle: str(r.handle), title: str(r.title), vendor: str(r.vendor), type: str(r.type), variants };
}

export const product = {
  /**
   * The product on the current page, read from what the theme already put there (no network):
   * a product JSON script, then window.meta.product, then ShopifyAnalytics.meta.product.
   * Returns null on pages that are not product pages.
   */
  current(): Product | null {
    for (const sel of JSON_SELECTORS) {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        try {
          const p = normalize(JSON.parse(el.textContent || ""));
          if (p) return p;
        } catch {
          /* not JSON, keep looking */
        }
      }
    }
    const w = window as unknown as { meta?: { product?: unknown }; ShopifyAnalytics?: { meta?: { product?: unknown } } };
    return normalize(w.meta?.product) ?? normalize(w.ShopifyAnalytics?.meta?.product);
  },
};
