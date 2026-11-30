import { create } from "./swap";

export { create, type Swap } from "./swap";
export { waitFor, type WaitOptions } from "./wait";

/** Default instance for the one-variation case. */
export const swap = create({ id: "default" });
