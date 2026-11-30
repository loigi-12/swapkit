import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shopify } from "../../src";

type W = { Shopify?: unknown; meta?: unknown; ShopifyAnalytics?: unknown };
const w = window as unknown as W;

const cartJson = (over: object = {}) => ({ token: "t", item_count: 1, total_price: 2500, currency: "USD", items: [], ...over });
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  delete w.Shopify;
  delete w.meta;
  delete w.ShopifyAnalytics;
  document.body.innerHTML = "";
  document.documentElement.lang = "";
});
afterEach(() => vi.unstubAllGlobals());

describe("cart", () => {
  it("get reads /cart.js with same-origin cookies and no token", async () => {
    fetchMock.mockResolvedValue(ok(cartJson()));
    const c = await shopify.cart.get();
    expect(c.token).toBe("t");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/cart.js");
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("same-origin");
    expect(JSON.stringify(init.headers)).not.toMatch(/token|authorization/i);
  });

  it("uses the shop's root URL from Shopify.routes.root, with or without a trailing slash", async () => {
    fetchMock.mockResolvedValue(ok(cartJson()));
    w.Shopify = { routes: { root: "/en-ca/" } };
    await shopify.cart.get();
    w.Shopify = { routes: { root: "/fr" } };
    await shopify.cart.get();
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/en-ca/cart.js", "/fr/cart.js"]);
  });

  it("add posts items with a default quantity, then returns the full cart", async () => {
    fetchMock.mockResolvedValueOnce(ok({ items: [{ id: 1 }] })).mockResolvedValueOnce(ok(cartJson({ item_count: 3 })));
    const c = await shopify.cart.add([{ id: 1 }, { id: 2, quantity: 2, properties: { gift: "yes" } }]);
    expect(c.item_count).toBe(3);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/cart/add.js");
    expect(JSON.parse(init.body)).toEqual({ items: [{ id: 1, quantity: 1 }, { id: 2, quantity: 2, properties: { gift: "yes" } }] });
    expect(fetchMock.mock.calls[1]![0]).toBe("/cart.js");
  });

  it("add accepts a single item and rejects an empty list", async () => {
    fetchMock.mockResolvedValue(ok(cartJson()));
    await shopify.cart.add({ id: 9 });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).items).toEqual([{ id: 9, quantity: 1 }]);
    await expect(shopify.cart.add([])).rejects.toThrow(/at least one/);
  });

  it("update and change post the right bodies and return the cart", async () => {
    fetchMock.mockResolvedValue(ok(cartJson({ item_count: 7 })));
    expect((await shopify.cart.update({ "123": 2, "456": 0 })).item_count).toBe(7);
    expect(fetchMock.mock.calls[0]![0]).toBe("/cart/update.js");
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ updates: { "123": 2, "456": 0 } });
    await shopify.cart.change(2, 0);
    expect(fetchMock.mock.calls[1]![0]).toBe("/cart/change.js");
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({ line: 2, quantity: 0 });
  });

  it("change rejects a line that is not 1-based", async () => {
    await expect(shopify.cart.change(0, 1)).rejects.toThrow(/1-based/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws Shopify's message on a failed request", async () => {
    fetchMock.mockResolvedValue(ok({ status: 422, message: "Cart Error", description: "All 1 sold out" }, 422));
    await expect(shopify.cart.add({ id: 1 })).rejects.toThrow("cart/add.js failed (422): All 1 sold out");
  });

  it("wraps network failures and non-JSON errors readably", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await expect(shopify.cart.get()).rejects.toThrow(/could not reach cart.js \(offline\)/);
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 500 }));
    await expect(shopify.cart.get()).rejects.toThrow(/cart.js failed \(500\)/);
  });
});

describe("onCartChange", () => {
  it("fires for changes made through swapkit and stops after unsubscribe", async () => {
    fetchMock.mockResolvedValue(ok(cartJson({ item_count: 4 })));
    const fn = vi.fn();
    const off = shopify.onCartChange(fn);
    await shopify.cart.update({ "1": 4 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0]![0].item_count).toBe(4);
    off();
    await shopify.cart.update({ "1": 5 });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("fetches a fresh cart when the theme dispatches cart:updated", async () => {
    fetchMock.mockResolvedValue(ok(cartJson({ item_count: 9 })));
    const fn = vi.fn();
    const off = shopify.onCartChange(fn);
    document.dispatchEvent(new CustomEvent("cart:updated"));
    await vi.waitFor(() => expect(fn).toHaveBeenCalled());
    expect(fn.mock.calls[0]![0].item_count).toBe(9);
    off();
  });

  it("accepts custom event names", async () => {
    fetchMock.mockResolvedValue(ok(cartJson()));
    const fn = vi.fn();
    const off = shopify.onCartChange(fn, { events: ["my:cart"] });
    document.dispatchEvent(new CustomEvent("cart:updated"));
    document.dispatchEvent(new CustomEvent("my:cart"));
    await vi.waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
    off();
  });
});

describe("product.current", () => {
  it("reads a product JSON script with no network", () => {
    document.body.innerHTML = `<script type="application/json" data-product-json>{"id":42,"handle":"tee","title":"Tee","vendor":"Acme","type":"Shirt","variants":[{"id":1,"title":"S","price":2500,"sku":"T-S","available":true},{"id":2,"public_title":"M","price":"2600"}]}</script>`;
    const p = shopify.product.current();
    expect(p).toMatchObject({ id: 42, handle: "tee", title: "Tee", vendor: "Acme", type: "Shirt" });
    expect(p!.variants).toEqual([
      { id: 1, title: "S", sku: "T-S", price: 2500, available: true },
      { id: 2, title: "M", sku: undefined, price: 2600, available: undefined },
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to window.meta.product, then ShopifyAnalytics", () => {
    w.ShopifyAnalytics = { meta: { product: { id: 7, variants: [{ id: 70, price: 100 }] } } };
    expect(shopify.product.current()?.id).toBe(7);
    w.meta = { product: { id: 8, variants: [] } };
    expect(shopify.product.current()?.id).toBe(8);
  });

  it("skips bad JSON and non-product JSON, and returns null off product pages", () => {
    document.body.innerHTML = `<script type="application/json" data-product-json>{nope</script><script type="application/json" id="ProductJson-x">{"hello":1}</script>`;
    expect(shopify.product.current()).toBeNull();
  });
});

describe("currency.format", () => {
  it("formats several currencies and respects their decimals", () => {
    expect(shopify.currency.format(2500, { currency: "USD", locale: "en-US" })).toBe("$25.00");
    expect(shopify.currency.format(2500, { currency: "EUR", locale: "de-DE" })).toBe("25,00 €");
    expect(shopify.currency.format(150000, { currency: "JPY", locale: "en-US" })).toBe("¥1,500");
    expect(shopify.currency.format(123456, { currency: "GBP", locale: "en-GB" })).toBe("£1,234.56");
    expect(shopify.currency.format(2500, { currency: "CAD", locale: "en-CA" })).toBe("$25.00");
  });

  it("defaults to the page's Shopify currency and locale", () => {
    w.Shopify = { currency: { active: "EUR" }, locale: "fr-FR" };
    expect(shopify.currency.format(1999)).toBe("19,99 €");
  });

  it("falls back to USD and handles zero and negatives", () => {
    expect(shopify.currency.format(0, { locale: "en-US" })).toBe("$0.00");
    expect(shopify.currency.format(-500, { locale: "en-US" })).toBe("-$5.00");
  });

  it("throws a clear error for bad input", () => {
    expect(() => shopify.currency.format(NaN)).toThrow(/number of cents/);
    expect(() => shopify.currency.format(100, { currency: "nope!" })).toThrow(/could not format/);
  });
});
