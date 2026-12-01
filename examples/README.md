# Dawn examples

Three variations written for Dawn (checked on Dawn 14.0.0). Each one is a single `variation.js` that expects the
`swapkit` global from `dist/swapkit.iife.js`.

| Example | What it does |
|---|---|
| `dawn-sticky-atc` | A bar sticks to the bottom once the real Add to cart button scrolls off screen. Its button clicks the real one. |
| `dawn-trust-badges` | A row of badges under the Add to cart button. The copy is placeholder text. |
| `dawn-free-shipping-bar` | A progress line at the top of the product info. Set `THRESHOLD_CENTS` to your real amount. |

None of them edits a theme file. They change the page in the visitor's browser only, and `swapkit.create({ id }).revert()`
puts it back (ids: `sticky-atc`, `trust-badges`, `free-shipping-bar`).

## Try one

1. Open a product page.
2. In the browser console, paste `dist/swapkit.iife.js`, then paste a `variation.js`.
3. Revert it with `swapkit.create({ id: "trust-badges" }).revert()`.

The sticky bar's button and the free-shipping bar's cart reads use the store's real cart. Adding an item changes that
visitor session's cart, the same as clicking the theme's own button.

## Testing-tool template

`convert/variation.js` is a blank starting point for a testing tool such as Convert. See [docs/convert.md](../docs/convert.md). `convert/variation-no-id.js` is the same template for a tool that gives you no variation id; it builds the id from the variation's code. `convert/variation-jquery.js` is for a variation that needs jQuery (the page's own or `window.convert.$`) and needs Swapkit 0.2.0.
