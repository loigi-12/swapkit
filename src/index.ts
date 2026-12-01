import { create } from "./swap";

export { create, type Swap } from "./swap";
export { bucket } from "./bucket";
export { antiFlicker, type AntiFlicker } from "./flicker";
export { type TrackCallback } from "./track";
export { shopify, type Cart, type CartItem, type LineInput, type Product, type ProductVariant, type FormatOptions } from "./shopify";
export { type ScriptOptions } from "./script";
export { waitFor, waitForGlobal, type WaitGlobalOptions, type WaitOptions } from "./wait";

/** Default instance for the one-variation case. */
export const swap = create({ id: "default" });
