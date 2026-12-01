# API

Everything is exported from `swapkit`. In the IIFE build the same names are properties of the global `swapkit`.

```ts
import { create, swap, waitFor, bucket, antiFlicker, shopify } from "swapkit";
```

## `create({ id, onTrack? })`

Creates the toolkit for one variation and returns a `Swap` instance.

- `id` is required. It names the variation and is written into the `data-swap` attribute of everything the instance adds.
- `onTrack(event)` is an optional callback that receives every event sent through `track()`.
- `eventPrefix` changes the `swap_` prefix on tracked event names. It exists so a tool that already sends events under another name can keep it.
- Each instance has its own undo list, so reverting one variation never touches another.
- Calling `create()` again with an id that is still live returns the same instance. A snippet that loads twice does not apply twice. After `revert()` the id is free again.

`swap` is a ready-made instance with the id `"default"`, for the one-variation case.

## Instance methods

Every method that changes the page records how to undo it. `revert()` runs the undos newest first.

| Method | What it does | Undo |
|---|---|---|
| `css(text)` | Adds a `<style data-swap>` to the head. Returns the element. | Removes the style tag. |
| `js(code)` | Runs a string of JavaScript, like `css` does for CSS. See Running JavaScript. | Removes the script tag. What the code did stays. |
| `script(src, opts)` | Loads an external script. See Loading scripts. | Removes the script tag. |
| `insert(ref, position, content)` | Inserts one element next to `ref`. `position` is `beforebegin`, `afterbegin`, `beforeend` or `afterend`. `content` is an HTML string with one root element, or an element. | Removes the inserted element. |
| `text(el, value)` | Replaces the content of `el` with text. | Restores the original child nodes, markup included. |
| `attr(el, name, value)` | Sets an attribute. A `null` value removes it. | Restores the previous value, or removes the attribute if there was none. |
| `classes(el, { add, remove })` | Adds and removes class names. | Restores the whole `class` attribute. An element that had none ends with none. |
| `style(el, props)` | Sets inline styles from an object such as `{ display: "none" }`. | Restores the whole `style` attribute. An element that had none ends with none. |
| `once(key, fn)` | Runs `fn` the first time for this key and returns its result. Later calls return `undefined`. | The keys are cleared by `revert()`. |
| `onRevert(fn)` | Registers your own cleanup, for example removing an event listener. | Runs during `revert()`. |
| `waitFor(selector, opts)` | Same as the standalone `waitFor`, and cancelled by `revert()`. | |
| `waitForGlobal(source, opts)` | Same as the standalone `waitForGlobal`, and cancelled by `revert()`. | |
| `onMedia(query, fn)` | See Media queries. | Removes the listener. |
| `log(...args)` | See Debug logging. | |
| `track(name, data)` | See Tracking. | |
| `bucket(testId, split)` | See Bucketing. | |
| `antiFlicker(css, opts)` | Like the standalone version, and also removed by `revert()`. | |
| `revert()` | Cancels pending waits, runs every undo newest first, clears `once` keys and frees the id. | |

If an undo throws, `revert()` logs a warning and carries on with the rest.

## `waitFor(selector, opts)`

Resolves with the first matching element, waiting for it to appear. It uses a MutationObserver and does not poll.

| Option | Default | Meaning |
|---|---|---|
| `timeout` | `5000` | Milliseconds before giving up. |
| `root` | `document` | Where to look. |
| `visible` | `false` | Only resolve once the element is not hidden by `display`, `visibility` or the `hidden` attribute, on itself or an ancestor. |
| `signal` | none | An `AbortSignal` that rejects the wait early. |

On timeout it rejects with `swapkit: timed out after 5000ms waiting for ".selector"`. When called on an instance, a pending wait rejects with an error named `SwapRevertedError` if the variation is reverted first, so nothing is injected into a page that was already put back.

## `waitForGlobal(source, opts)`

Resolves with a value that a script defines later, such as jQuery or one of its plugins, once the value is truthy.

```js
const $ = await sk.waitForGlobal("jQuery");
await sk.waitForGlobal("jQuery.fn.slick");                       // a dotted path from window
await sk.waitForGlobal(() => window.jQuery || window.convert.$); // or a function
```

- `source` is a dotted path from `window`, or a function that returns the value. A function that throws counts as "not there yet", so `() => window.convert.$` is safe before `convert` exists.
- It resolves with the value, so `const $ = await sk.waitForGlobal("jQuery")` works.
- A script appearing does not change the DOM, so there is nothing to observe. It checks every 50 ms until the timeout. Use `waitFor` for elements, and this only for scripts.

| Option | Default | Meaning |
|---|---|---|
| `timeout` | `5000` | Milliseconds before giving up. |
| `signal` | none | An `AbortSignal` that rejects the wait early. |

On timeout it rejects with `swapkit: timed out after 5000ms waiting for global "jQuery.fn.slick"`. For a function source the message says `a custom check`. A bad `source` (an empty string, or something that is not a string or function) rejects at once. On an instance, a pending wait rejects with `SwapRevertedError` if the variation is reverted first.

## Running JavaScript: `sk.js(code)`

The counterpart of `css`. `sk.css(text)` injects a string of CSS. `sk.js(code)` runs a string of JavaScript. The usual use is making the buttons in HTML you just inserted work.

```js
sk.css(".swap-box button { padding: 1rem }");
sk.insert(target, "afterend",
  '<div class="swap-box"><button id="swap-add">Add</button> <span id="swap-count">0</span></div>');

sk.js(`
  var count = 0;
  document.getElementById("swap-add").addEventListener("click", function () {
    document.getElementById("swap-count").textContent = String(++count);
  });
`);
```

- The code runs at once, inside its own function, so its variables do not leak into the page. It becomes a `<script data-swap="<id>">` tag in the head. The tag is returned.
- If the code throws, `sk.js` throws the same error, so you can catch it like any other.
- **Revert removes the tag, but not what the code already did.** That is different from `css`, where removing the tag undoes the style. Wire your buttons **inside HTML you inserted**: when `revert()` removes that HTML, the listeners go with it, and the result is clean. A listener on something the page already had, a timer, or a change to a global stays until you remove it yourself, for example with `sk.onRevert`.
- `sk.js` is the one place Swapkit runs a string as code, and only when you pass it one. A page with a strict Content Security Policy that blocks inline scripts stops the code from running. Swapkit detects that and throws `swapkit: js() code did not run. The page's Content Security Policy probably blocks inline scripts`. In that case write the logic as normal variation code instead, and attach the listeners directly with `addEventListener` plus `sk.onRevert`.
- Empty or non-string code throws `swapkit: js() needs a string of code`.

**When not to use it.** If the code is already part of your variation, call it directly. `sk.js` adds nothing over plain JavaScript in that case, and it is the one helper that a strict Content Security Policy can block. It is for when JavaScript arrives as a string, or when it should run in its own scope as a separate tag.

## Loading scripts: `sk.script(src, opts)`

The script counterpart of `css`. It adds a `<script src>` tag to the head, waits for it to load and run, and resolves with the `<script>` element.

```js
await sk.script("https://cdn.jsdelivr.net/npm/slick-carousel@1.8.1/slick/slick.min.js");
$(gallery).slick({ slidesToShow: 1 });
```

| Option | Default | Meaning |
|---|---|---|
| `timeout` | `10000` | Milliseconds before giving up. |
| `integrity` | none | A Subresource Integrity hash such as `"sha384-..."`. The browser refuses the file if it does not match. Also sets `crossorigin="anonymous"`. |

- The tag is created with `createElement`, so it runs. A script tag parsed from an HTML string does not run, which is why `sk.insert(head, "beforeend", '<script src=...>')` is not a way to load a script.
- The tag is marked `data-swap="<id>"` and removed on `revert()`. **Removing the tag does not unload code that already ran**, so a library you loaded stays in the page. That is harmless, and the next run can check for it before loading again.
- Asking the same instance for the same URL again returns the same promise, so the script is added once. After a failed load, a new call tries again.
- It does not check whether the library is already on the page. Do that yourself: `if (!window.jQuery.fn.slick) await sk.script(...)`. Loading a library that is already there, such as jQuery, can break the page.
- On failure it rejects with `swapkit: could not load script <url> (blocked, missing or offline)`, or on timeout with `swapkit: timed out after 10000ms loading script <url>`. A pending load rejects with `SwapRevertedError` if the variation is reverted, and its tag is removed.
- Only load scripts you trust. A script runs with the same access as the page. Pin versions in CDN addresses, and use `integrity` where you can. A store's Content Security Policy can block a host, which shows up as the "blocked" error.
- It loads a file by URL. To run a string of code that you have in the variation, use `sk.js` (next section).

### Samples for `sk.script`

**Load one script and use it**

```js
const sk = swapkit.create({ id: "gallery" });

await sk.script("https://cdn.jsdelivr.net/npm/slick-carousel@1.8.1/slick/slick.min.js");
$(".gallery").slick({ slidesToShow: 1 });
```

**Load it only if it is missing**

```js
const $ = await sk.waitForGlobal("jQuery");
if (!$.fn.slick) {
  await sk.script("https://cdn.jsdelivr.net/npm/slick-carousel@1.8.1/slick/slick.min.js");
}
```

**In order, when the second needs the first**

```js
await sk.script("https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js");
await sk.script("https://cdn.jsdelivr.net/npm/slick-carousel@1.8.1/slick/slick.min.js");  // needs jQuery
```

**In parallel, when they do not depend on each other**

```js
await Promise.all([
  sk.script("https://cdn.jsdelivr.net/npm/dayjs@1.11.13/dayjs.min.js"),
  sk.script("https://cdn.jsdelivr.net/npm/lodash@4.17.21/lodash.min.js"),
]);
```

**With an integrity hash**

The browser refuses the file if its contents do not match the hash, so a changed or tampered file never runs:

```js
await sk.script("https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js", {
  integrity: "sha384-1H217gwSVyLSIfaLxHbE7dRb3v4mYCKbpQvzx0cegeju1MVsGrX5xXxAvs/HgeFs",
});
```

To get the hash for your own file: `curl -sL <url> | openssl dgst -sha384 -binary | openssl base64 -A`, then put `sha384-` in front. A wrong hash rejects with the same "could not load script" error as a missing file, and nothing from the file runs.

**Handle a failure and a slow host**

```js
try {
  await sk.script("https://cdn.example.com/widget.js", { timeout: 4000 });
} catch (err) {
  if (err.name === "SwapRevertedError") return;   // reverted on purpose
  console.error(err);                              // "swapkit: timed out after 4000ms loading script ..."
  sk.revert();                                     // never leave a half-applied change
}
```

All of these were run in Chrome: the integrity hash is the real one for jQuery 3.7.1, a wrong hash was refused, and the in-order and parallel loads defined their libraries.

## Media queries: `sk.onMedia(query, fn)`

Calls `fn(matches)` now, then again whenever the media query starts or stops matching. `query` is any standard media query string.

```js
sk.onMedia("(max-width: 749px)", (isMobile) => {
  if (isMobile) { /* show the mobile version */ } else { /* show the desktop version */ }
});
```

- The first call happens at once with the current state, so you do not need a separate "initial check".
- It returns a function that stops listening early. Calling it twice is safe.
- `revert()` stops it too, so the listener cannot outlive the variation.
- A callback that throws on a later change is logged with `console.error` and does not stop future changes. If the first call throws, the error reaches you and the listener is still removed on revert.
- An empty or non-string query throws `swapkit: onMedia() needs a media query string`.

Changes you make inside `fn` through `sk` (such as `sk.insert`) are undone by `revert()` like any other. If you remove one yourself when the query stops matching, the undo is harmless.

## Debug logging: `sk.log(...args)`

Prints `[swapkit:<id>] ...args` to the console, but only when debugging is switched on in that browser. Real visitors never see it.

| Way to switch it on | How |
|---|---|
| In the address | Add `?swap_debug=1` to the page URL. `?swap_debug=0` forces it off. |
| In the browser | Run `localStorage.swap_debug = "1"` in the console. Remove it to turn it off. |

When debugging is on, Swapkit also logs its own actions for that instance: it was created, `once` skipped a repeat, a `track` call, a `waitFor` or `waitForGlobal` that found its target or failed, an `onMedia` setup, and `revert` with the number of undos it ran. When it is off, none of this runs beyond a cheap check.

## Bucketing: `bucket(testId, split = [50, 50])`

Returns a variant letter for this visitor: `"A"`, `"B"`, and so on up to `"H"`. `split` holds one weight per variant, so `[10, 90]` gives A about 10% and B about 90%.

- The choice is saved in localStorage and in a cookie (`swap_<testId>`, one year, `SameSite=Lax`). If one is blocked the other is used. If both are blocked the letter stays the same for the rest of the page load.
- Add `?swap=<testId>:B` to the URL to force a letter. A forced letter is never saved, so previews do not change the visitor's real group. A letter outside the split is ignored.
- It throws a clear error for an empty id, more than 8 variants, a negative weight, or weights that add up to zero.

## Tracking: `track(name, data)`

Sends an event named `swap_<name>` with `data` merged in, to everything that is present:

- `window.dataLayer` (created if missing)
- `gtag("event", ...)` when `window.gtag` is a function
- a `swap:track` event on `window`, with the event in `detail`
- the `onTrack` callback given to `create()`

A failure in one destination never stops the others and never reaches the page. The usual exposure call is `sk.track("exposure", { test, variant })`, which sends `swap_exposure`.

## `antiFlicker(css, { timeout = 1500 })`

Adds a `<style data-swap="anti-flicker">` with your CSS, for example `.product-form { opacity: 0 !important }`, and returns `{ done() }`. Call `done()` once the variation is ready. The style is always removed after `timeout` milliseconds, even if `done()` is never called, so a bug cannot leave the page blank. `done()` is safe to call more than once.

## `shopify`

### `shopify.cart`

All calls use `fetch` against `/cart.js`, `/cart/add.js`, `/cart/update.js` and `/cart/change.js`, under the root from `window.Shopify.routes.root` (default `/`). They send same-origin cookies, because the cart lives in a cookie. No tokens or API keys are used.

| Method | Returns |
|---|---|
| `get()` | The cart. |
| `add(items)` | The updated cart. `items` is one `{ id, quantity?, properties?, selling_plan? }` or an array. `id` is a variant id and `quantity` defaults to 1. |
| `update(updates)` | The updated cart. `updates` maps variant ids or line keys to quantities, for example `{ "123": 2, "456": 0 }`. |
| `change(line, quantity)` | The updated cart. `line` is 1-based. Quantity `0` removes the line. |

A failed request throws an error such as `swapkit: cart/add.js failed (422): All 1 sold out`. A network failure throws `swapkit: could not reach cart.js (...)`.

These calls change the visitor's real cart, the same as the theme's own buttons.

### `shopify.onCartChange(fn, { events? })`

Calls `fn(cart)` after the cart changes. It fires for changes made through `shopify.cart`, and when the theme dispatches `cart:updated`, `cart:refresh` or `cart:change` on the document (pass `events` to change this list). For a theme event the cart is fetched fresh. It returns a function that stops listening. Some themes, Dawn included, do not dispatch DOM cart events, so you may need to watch the cart icon instead. See `examples/dawn-free-shipping-bar`.

### `shopify.product.current()`

Returns `{ id, handle?, title?, vendor?, type?, variants: [{ id, title?, sku?, price?, available? }] }` for the product on the page, or `null` on other pages. It reads what the theme already put there and makes no network call: a product JSON script (`data-product-json`, `ProductJson-*` and similar), then `window.meta.product`, then `window.ShopifyAnalytics.meta.product`. Prices are numbers as the page provides them, usually cents. On Dawn it comes from `window.meta.product`, which has no `title`.

### `shopify.currency.format(cents, { currency?, locale? })`

Formats a price given in hundredths of the currency, as `cart.js` returns it. It divides by 100 and uses `Intl.NumberFormat`, so decimals follow the currency. The currency defaults to `Shopify.currency.active`, then `USD`. The locale defaults to `Shopify.locale`, then the page language. It throws a clear error for a non-number or an unknown currency code.

## Rules the library follows

- No `eval`, no `new Function`, no inline event attributes. The one exception is `sk.js`, which runs a string of code only when you pass it one.
- Everything added to the DOM carries `data-swap`.
- Helpers throw readable errors. Nothing throws into the page unexpectedly from a background task.
- No runtime dependencies.

## Browser support

The build targets ES2020 and uses `MutationObserver`, `AbortController`, `Element.replaceChildren` and `Intl.NumberFormat`. The real-browser tests run in Chrome.
