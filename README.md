# Swapkit

A small JavaScript library that makes A/B test variations on Shopify themes safe to apply and safe to undo.

Themes re-render, lazy-load and differ from one another, so variation code is fragile: the element is not there yet, the page flickers, the code runs twice, and there is no clean way back. Swapkit gives variation authors a few primitives so those mistakes cannot happen.

Install: `npm install swapkit`. Version 0.2.0.

## What it gives you

- `waitFor` resolves when an element appears. It uses a MutationObserver, not polling, and times out with a readable error. `waitForGlobal` does the same for a script that defines jQuery or a plugin later.
- `js` runs a string of JavaScript, like `css` does for CSS, for example the code that makes inserted buttons work.
- `script` loads an external script, and removes its tag on revert.
- `onMedia` runs a function for a media query now and on every change, and stops on revert.
- `log` prints debug messages only when `?swap_debug=1` is in the address, so visitors never see them.
- `once` stops a variation running twice.
- Every change (`css`, `insert`, `text`, `attr`, `classes`, `style`) records its own undo. `revert()` puts the page back exactly as it was.
- `create({ id })` gives each variation its own undo list, so two variations on one page cannot revert each other.
- `bucket` assigns visitors to a sticky group, and `?swap=test:B` forces one for previewing.
- `track` sends events to `dataLayer`, GA4 and your own callback.
- `antiFlicker` hides the target until the variation is ready, and always removes itself after a timeout.
- `shopify.cart`, `shopify.product`, `shopify.currency` and `shopify.onCartChange` cover the Shopify parts.

No runtime dependencies. ESM and IIFE builds. The IIFE build is checked to stay under 5 KB gzipped.

## Quick start

```js
const sk = swapkit.create({ id: "trust-badges" });

sk.once("build", async () => {
  const buttons = await sk.waitFor(".product-form__buttons", { timeout: 8000 });
  sk.css(".swap-badges { display: flex; gap: 1rem; list-style: none; padding: 0 }");
  sk.insert(buttons, "afterend",
    '<ul class="swap-badges"><li>Secure checkout</li><li>Easy returns</li></ul>');
});

// Put the page back exactly as it was:
sk.revert();
```

To use it in a testing tool, paste `dist/swapkit.iife.js` (it defines a global called `swapkit`), then your variation. In a bundled project, import the ESM build.

```bash
npm install
npm run build        # dist/swapkit.js, dist/swapkit.iife.js, types, size check
```

## Before and after

Three variations on a Dawn 14 product page, from `examples/`. Each was applied in the browser and reverted with `revert()`, with no theme files edited.

**Free-shipping bar**: a progress line above the product title.

| Before | After |
|---|---|
| ![Product page before](https://raw.githubusercontent.com/loigi-12/swapkit/master/docs/img/free-shipping-bar-before.png) | ![Free-shipping bar added](https://raw.githubusercontent.com/loigi-12/swapkit/master/docs/img/free-shipping-bar-after.png) |

**Trust badges**: a row under the Add to cart button.

| Before | After |
|---|---|
| ![Product page before](https://raw.githubusercontent.com/loigi-12/swapkit/master/docs/img/trust-badges-before.png) | ![Trust badges added](https://raw.githubusercontent.com/loigi-12/swapkit/master/docs/img/trust-badges-after.png) |

**Sticky add to cart**: a bar that appears once the real button scrolls off screen.

| Before | After |
|---|---|
| ![Scrolled product page before](https://raw.githubusercontent.com/loigi-12/swapkit/master/docs/img/sticky-atc-before.png) | ![Sticky bar added](https://raw.githubusercontent.com/loigi-12/swapkit/master/docs/img/sticky-atc-after.png) |

The screenshots hide a third-party review popup that floats at the bottom left of this shop, so it does not cover the example. Regenerate them with `node scripts/screenshots.mjs <product-url>` after `npm run build`.

## Docs

- [Developer guide](https://github.com/loigi-12/swapkit/blob/master/docs/DEVELOPER.md): architecture, every source file, why it exists, tests, release
- [API reference](https://github.com/loigi-12/swapkit/blob/master/docs/API.md)
- [Using Swapkit with Convert, VWO or Intelligems](https://github.com/loigi-12/swapkit/blob/master/docs/convert.md), with a copy-paste template
- [Recipes](https://github.com/loigi-12/swapkit/blob/master/docs/recipes.md)
- [Dawn examples](https://github.com/loigi-12/swapkit/blob/master/examples/README.md): sticky add to cart, trust badges, free-shipping bar

## What it does not do

- It makes a variation safe to apply and undo. It does not decide whether a variation wins. Pair it with a testing tool and your own analytics.
- It has no statistics engine, visual editor or server-side targeting, and it does not deploy to live stores.
- It never edits theme files. It changes the page in the visitor's browser only.

## Caveats

- Tested on Dawn 14 and on fixture pages. Other themes may need different selectors, and some do not dispatch the cart events `onCartChange` listens for.
- `antiFlicker` trades a short hidden state for no flash of the original. The failsafe timeout keeps that bounded.
- `shopify.cart` calls change the visitor's real cart.
- Price formatting divides Shopify's integer prices by 100. Check zero-decimal currencies such as JPY against a real cart before relying on them.
- The real-browser tests run in Chrome.

## Development

```bash
npm run check      # typecheck, unit tests (Vitest, jsdom), build and size check
npm run test:e2e   # real-browser tests (Playwright, uses the Chrome on your machine)
npm run check:all  # both
```

## Licence

MIT
