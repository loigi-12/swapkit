export interface CartItem {
  id: number;
  key: string;
  quantity: number;
  title: string;
  price: number;
  line_price: number;
  [key: string]: unknown;
}

export interface Cart {
  token: string;
  item_count: number;
  total_price: number;
  currency: string;
  items: CartItem[];
  [key: string]: unknown;
}

export interface LineInput {
  /** Variant id. */
  id: number | string;
  /** Default 1. */
  quantity?: number;
  properties?: Record<string, string>;
  selling_plan?: number | string;
}

/** Fired on window after every cart change made through swapkit. `detail` is the new cart. */
export const CART_EVENT = "swap:cart-changed";

function root(): string {
  const r = (window as unknown as { Shopify?: { routes?: { root?: string } } }).Shopify?.routes?.root ?? "/";
  return r.endsWith("/") ? r : r + "/";
}

async function request(path: string, body?: unknown): Promise<unknown> {
  const url = root() + path;
  let res: Response;
  try {
    // The cart lives in a cookie, so same-origin cookies are needed. No tokens or API keys are used.
    res = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    throw new Error(`swapkit: could not reach ${path} (${(err as Error).message})`);
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const d = data as { description?: string; message?: string } | null;
    throw new Error(`swapkit: ${path} failed (${res.status})${d?.description || d?.message ? ": " + (d.description || d.message) : ""}`);
  }
  return data;
}

function changed(cart: Cart): Cart {
  try {
    window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: cart }));
  } catch {
    /* ignore */
  }
  return cart;
}

export const cart = {
  /** Read the current cart. */
  async get(): Promise<Cart> {
    return (await request("cart.js")) as Cart;
  },

  /** Add one or more variants, then return the updated cart. */
  async add(items: LineInput | LineInput[]): Promise<Cart> {
    const list = (Array.isArray(items) ? items : [items]).map((i) => ({ ...i, quantity: i.quantity ?? 1 }));
    if (!list.length) throw new Error("swapkit: cart.add() needs at least one item");
    await request("cart/add.js", { items: list });
    // add.js returns only the added lines, so read the whole cart.
    return changed(await cart.get());
  },

  /** Set quantities by variant id or line key, for example { "123": 2, "456": 0 }. */
  async update(updates: Record<string, number>): Promise<Cart> {
    return changed((await request("cart/update.js", { updates })) as Cart);
  },

  /** Set the quantity of one line. `line` is 1-based, as in Shopify. Quantity 0 removes it. */
  async change(line: number, quantity: number): Promise<Cart> {
    if (!Number.isInteger(line) || line < 1) throw new Error("swapkit: cart.change() line is 1-based, for example 1 for the first line");
    return changed((await request("cart/change.js", { line, quantity })) as Cart);
  },
};

const THEME_EVENTS = ["cart:updated", "cart:refresh", "cart:change"];

/**
 * Call fn with the new cart after it changes. Fires for changes made through swapkit, and for these
 * events if the theme dispatches them on document or window (themes differ, so check yours):
 * cart:updated, cart:refresh, cart:change. For a theme event the cart is fetched fresh.
 * Returns a function that stops listening.
 */
export function onCartChange(fn: (cart: Cart) => void, opts: { events?: string[] } = {}): () => void {
  const own = (e: Event) => fn((e as CustomEvent<Cart>).detail);
  const theme = () => {
    cart.get().then(fn, () => {});
  };
  const names = opts.events ?? THEME_EVENTS;
  window.addEventListener(CART_EVENT, own);
  names.forEach((n) => document.addEventListener(n, theme));
  return () => {
    window.removeEventListener(CART_EVENT, own);
    names.forEach((n) => document.removeEventListener(n, theme));
  };
}
