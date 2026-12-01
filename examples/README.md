# Dawn examples

Three variations written for Dawn (checked on Dawn 14.0.0). Each one is a single `variation.js` that expects the
`swapkit` global from `dist/swapkit.iife.js`.

| Example | What it does |
|---|---|
| `dawn-sticky-atc` | A bar sticks to the bottom once the real Add to cart button scrolls off screen. Its button clicks the real one. |
| `dawn-trust-badges` | A row of badges under the Add to cart button. The copy is placeholder text. |
| `dawn-free-shipping-bar` | A progress line at the top of the product info. Set `THRESHOLD_CENTS` to your real amount. |
| `dawn-size-help` | A "Need help with sizing?" toggle above Add to cart. Shows `sk.css`, `sk.insert` and `sk.js`: the JavaScript that makes the inserted button work is passed as a string, with a plain-code fallback for stores that block inline scripts. Needs the newest Swapkit. |
| `dawn-ships-by` | "Order today, ships by <date>" under the price. Shows `sk.script`: it loads day.js from a CDN only when the page does not have it, then uses it. The three-day estimate is a placeholder. Needs the newest Swapkit. |

The size-help and ships-by examples use `sk.js` and `sk.script`, which are newer than version `0.2.0`. Use a build of this repository until they are released. None of them edits a theme file. They change the page in the visitor's browser only, and `swapkit.create({ id }).revert()`
puts it back (ids: `sticky-atc`, `trust-badges`, `free-shipping-bar`).

## Try one

1. Open a product page.
2. In the browser console, paste `dist/swapkit.iife.js`, then paste a `variation.js`.
3. Revert it with `swapkit.create({ id: "trust-badges" }).revert()`.

The sticky bar's button and the free-shipping bar's cart reads use the store's real cart. Adding an item changes that
visitor session's cart, the same as clicking the theme's own button.

## Testing-tool template

`convert/variation.js` is a blank starting point for a testing tool such as Convert. See [docs/convert.md](../docs/convert.md). `convert/variation-no-id.js` is the same template for a tool that gives you no variation id; it builds the id from the variation's code. `convert/variation-jquery.js` is for a variation that needs jQuery (the page's own or `window.convert.$`) and needs Swapkit 0.2.0.

Screenshots from the live Dawn store: [size help](../docs/img/size-help-after.png), [ships by](../docs/img/ships-by-after.png).
