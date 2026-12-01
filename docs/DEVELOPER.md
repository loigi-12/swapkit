# Swapkit developer guide

This guide explains the whole codebase: what each part does, why it exists, how it is built and tested, and how to change it safely. Read it top to bottom once, then use the table of contents to jump back.

For the public API alone, see [API.md](API.md). For short usage patterns, see [recipes.md](recipes.md).

## Contents

1. [What Swapkit is for](#1-what-swapkit-is-for)
2. [Using it in five minutes](#2-using-it-in-five-minutes)
3. [Architecture](#3-architecture)
4. [Repository layout](#4-repository-layout)
5. [Build and tooling](#5-build-and-tooling)
6. [Source walkthrough](#6-source-walkthrough)
   - [index.ts](#61-srcindexts)
   - [swap.ts](#62-srcswapts)
   - [dom.ts](#63-srcdomts)
   - [wait.ts](#64-srcwaitts) (`waitFor`, `waitForGlobal`)
   - [bucket.ts](#65-srcbucketts)
   - [track.ts](#66-srctrackts)
   - [script.ts](#610-srcscriptts)
   - [debug.ts and onMedia](#69-srcdebugts-and-onmedia)
   - [flicker.ts](#67-srcflickerts)
   - [shopify/](#68-srcshopify)
7. [Design decisions and trade-offs](#7-design-decisions-and-trade-offs)
8. [Testing](#8-testing)
9. [The Dawn examples](#9-the-dawn-examples)
10. [How Hypo uses Swapkit](#10-how-hypo-uses-swapkit)
11. [Extending Swapkit](#11-extending-swapkit)
12. [Release checklist](#12-release-checklist)
13. [Known limits](#13-known-limits)
14. [Glossary](#14-glossary)

---

## 1. What Swapkit is for

An A/B test on a Shopify store usually works like this: a testing tool loads a small script for half of the visitors, and the script changes the page. Shopify themes make that fragile:

| Problem | What goes wrong |
|---|---|
| The element is not there yet | The script runs before the theme has rendered the product form, so the change silently does nothing, or throws. |
| The page flickers | The visitor sees the original for a moment, then it jumps to the variation. |
| The code runs twice | A re-render, or a script that loads twice, injects the same banner two times. |
| There is no way back | Edits are scattered across the page, so removing the variation leaves leftovers. |
| Two tests collide | Reverting one test also removes changes made by another. |

Swapkit gives the person writing a variation a few safe primitives so those mistakes cannot happen. Each primitive maps to one problem above:

| Problem | Swapkit's answer |
|---|---|
| Not there yet | `waitFor` |
| Flicker | `antiFlicker`, with a timeout failsafe |
| Runs twice | `once`, and `create()` returning the same instance for a live id |
| No way back | every change records its own undo, and `revert()` runs them |
| Two tests collide | one instance per variation, each with its own undo list |

**What it deliberately does not do.** It has no statistics engine, no visual editor, no server-side targeting and no auto-deploy. It makes a variation safe to apply and undo. It does not decide whether the variation wins.

**Where it came from.** Hypo, a separate project in this portfolio, already had a small runtime string with the same ideas. Swapkit is the clean, typed, standalone, published version, plus the Shopify-specific parts Hypo did not have (cart helpers, price formatting, anti-flicker). Hypo now uses Swapkit's build as its runtime (see [section 10](#10-how-hypo-uses-swapkit)). Swapkit was written from scratch. It borrows no code or structure from any employer's tooling.

## 2. Using it in five minutes

### Load it

In a testing tool, paste the contents of `dist/swapkit.iife.js`. It defines a global called `swapkit`. In a bundled project, import the ES module:

```js
import { create } from "swapkit";
```

### Write a variation

```js
const sk = swapkit.create({ id: "trust-badges" });

sk.once("build", async () => {
  // Wait for the real element instead of assuming it exists.
  const buttons = await sk.waitFor(".product-form__buttons", { timeout: 8000 });

  sk.css(".swap-badges { display: flex; gap: 1rem; list-style: none; padding: 0 }");
  sk.insert(buttons, "afterend",
    '<ul class="swap-badges"><li>Secure checkout</li><li>Easy returns</li></ul>');
});
```

### Put the page back

```js
sk.revert();   // the style tag and the list are gone, nothing else was touched
```

### Show it to half of the visitors and report it

```js
const variant = sk.bucket("trust-badges");               // "A" or "B", sticky
sk.track("exposure", { test: "trust-badges", variant }); // sends swap_exposure
if (variant !== "B") return;
// ...apply the change
```

Preview a side with `?swap=trust-badges:B` or `?swap=trust-badges:A` at the end of the page address.

## 3. Architecture

### The core idea: change and undo are created together

Every helper that changes the page does two things in one call: it makes the change, and it pushes the way to undo it onto a list owned by that variation. There is no separate "cleanup" step to forget.

```
 variation code
      │  sk.css(...)  sk.insert(...)  sk.style(...)
      ▼
 ┌───────────────────────────────┐        ┌──────────────────┐
 │  Swap instance  id: "badges"  │ change │   the page (DOM) │
 │                               │ ─────▶ │                  │
 │  undo list (stack)            │        └──────────────────┘
 │   3. restore style attribute  │                ▲
 │   2. remove inserted node     │                │ undo, newest first
 │   1. remove style tag         │ ───────────────┘
 └───────────────────────────────┘      sk.revert()
```

`revert()` pops the list from the top, so changes are undone in reverse order. That matters when two changes touch the same element: the later one is undone first, and the element ends in its original state.

### Three ideas that run through the whole codebase

1. **One instance per variation.** State (the undo list, the `once` keys, the pending waits) lives inside the instance created by `create()`. There is no shared global list, so two variations cannot revert each other.
2. **Observe, do not poll.** Waiting for an element uses a `MutationObserver`. It reacts when the page changes and costs nothing while the page is idle. The one exception is `waitForGlobal`: a script defining a global does not change the DOM, so there is nothing to observe and it has to check on a timer. It is kept separate, and the docs say to use `waitFor` for elements.
3. **Failsafes everywhere.** Anything that could leave the page worse than before has an upper bound: `waitFor` times out, `antiFlicker` removes itself after a timeout, a cleanup that throws does not stop the others, and storage failures never throw.

### Module map

```
index.ts ── exports the public API and the default instance
   │
   ├── swap.ts ──── create(): builds an instance from the pieces below
   │      ├── dom.ts ───── css, insert, text, attr, classes, style (+ their undos)
   │      ├── wait.ts ──── waitFor and waitForGlobal (standalone), wrapped per instance
   │      ├── bucket.ts ── sticky variant assignment
   │      ├── track.ts ─── event fan-out (dataLayer, gtag, window event, callback)
   │      ├── script.ts ── loadScript (sk.script)
   │      ├── debug.ts ─── debug switch and log (sk.log, and the library's own logging)
   │      └── flicker.ts ─ antiFlicker
   │
   └── shopify/ ──── cart.ts, product.ts, currency.ts  (independent of instances)
```

The Shopify helpers are standalone. They do not register undos, because a cart change is a real server-side change that cannot be reverted by removing a DOM node.

## 4. Repository layout

```
swapkit/
  src/
    index.ts          public exports and the default instance
    swap.ts           create(), the Swap type, per-instance state
    dom.ts            the six undoable DOM helpers
    wait.ts           waitFor, waitForGlobal
    bucket.ts         bucket (sticky assignment)
    track.ts          sendTrack (event fan-out)
    script.ts         loadScript (sk.script)
    debug.ts          isDebug, debugLog (the debug switch)
    flicker.ts        antiFlicker
    shopify/
      index.ts        the `shopify` object and its types
      cart.ts         cart.get/add/update/change and onCartChange
      product.ts      product.current
      currency.ts     currency.format
  test/
    unit/             Vitest tests, run in jsdom
    e2e/              Playwright tests, run in real Chrome
      fixtures/       local product page used by the e2e tests
      helpers.ts      serves the fixtures and the built library
  examples/           three Dawn variations (one variation.js each)
  docs/               API.md, recipes.md, DEVELOPER.md, img/
  scripts/
    build.mjs         clean, bundle ESM and IIFE, emit types, size check
    size-check.mjs    fails the build above 5 KB gzipped
    screenshots.mjs   regenerates the README screenshots
  dist/               build output (not committed)
```

## 5. Build and tooling

### Commands

| Command | What it does |
|---|---|
| `npm run typecheck` | `tsc --noEmit` over `src` and `test`. |
| `npm test` | Unit tests with Vitest in jsdom. |
| `npm run build` | Cleans `dist/`, builds ESM and IIFE, emits type declarations, runs the size check. |
| `npm run check` | Typecheck, unit tests, build. This is the everyday gate. |
| `npm run test:e2e` | Builds, then runs the Playwright tests in real Chrome. |
| `npm run check:all` | `check` followed by the e2e tests. |

### TypeScript settings (`tsconfig.json`)

- `strict: true`, plus `noUncheckedIndexedAccess`, `noUnusedLocals` and `noUnusedParameters`. The library runs inside other people's pages, so it is written to be strict about types. `noUncheckedIndexedAccess` is why a few lines use `as number` or `as string` after a length check.
- `target: ES2020`. The code uses optional chaining, nullish coalescing and `MutationObserver`, `AbortController`, `Element.replaceChildren` and `Intl.NumberFormat`. These are supported by every current browser.
- `tsconfig.build.json` extends it with `rootDir: "src"` and includes only `src`, so declarations for tests are never emitted.
- `types: ["node"]` is set only so the e2e helpers can use `node:fs`.

### The build (`scripts/build.mjs`)

1. **Clean `dist/`.** Added after a dry run of `npm pack` showed stale type files from an early build would have been published.
2. **ESM** to `dist/swapkit.js`, for bundlers and `npm install`.
3. **IIFE** to `dist/swapkit.iife.js` with the global name `swapkit`, for pasting into a testing tool. Both are minified, target ES2020, and bundle everything (there are no dependencies to leave out).
4. **Type declarations** to `dist/types/`, from `tsconfig.build.json`.
5. **Size check** (`scripts/size-check.mjs`): gzips the IIFE at level 9 and fails the build if it is over 5 KB. It is about 3.65 KB now. The limit exists because the IIFE is pasted into testing tools, where script size adds to page weight on every visit.

### Why no runtime dependencies

A library injected into a store's pages should not bring other code with it. Every dependency would add size, a supply-chain surface and a version to track. The helpers needed are small enough to write directly.

### Packaging (`package.json`)

- `"type": "module"` and `"sideEffects": false` so bundlers can drop what is unused.
- `exports` points to the ESM build and its types. The `files` list is `dist`, `docs/*.md`, `README.md` and `LICENSE`, so the screenshots and tests are not published.

## 6. Source walkthrough

### 6.1 `src/index.ts`

Exports the public API and creates one ready-made instance:

```ts
export const swap = create({ id: "default" });
```

**Purpose.** Many variations are one script for one test. For those, writing `swapkit.swap.css(...)` is simpler than creating an instance. **Trade-off.** Creating an instance at import time is a small side effect. It only registers the id `"default"` in memory and touches nothing on the page, so `package.json` still marks the package `sideEffects: false`. The default instance behaves like any other instance, and its id is taken, so do not create a second one called `"default"`.

### 6.2 `src/swap.ts`

The `Swap` interface is the contract; the types were written first and the code follows them. `create()` builds one instance from the other modules.

```ts
const instances = new Map<string, Swap>();

export function create(opts: { id: string; onTrack?: TrackCallback; eventPrefix?: string }): Swap {
  const id = opts?.id;
  if (!id || typeof id !== "string") throw new Error("swapkit: create() needs an id");
  const existing = instances.get(id);
  if (existing) return existing;
  ...
}
```

**Per-instance state** lives in closures, not on `this`:

| State | Purpose |
|---|---|
| `cleanups` | The undo stack. Every helper pushes onto it through `register`. |
| `fired` | The keys already seen by `once`. |
| `controller` | An `AbortController` whose signal cancels pending waits on revert. |

**Why closures.** The methods do not use `this`, so they can be copied or passed around (Hypo's compatibility layer copies them with `Object.assign`) without breaking.

**`create()` returns the same instance for a live id.** Without this, a snippet that a testing tool loads twice would build two instances and apply the change twice. The registry (`instances`) makes the second call a no-op. After `revert()` the id is removed from the registry, so it can be created again.

**`waitFor` and `waitForGlobal` are wrapped.** The standalone versions know nothing about instances. The instance versions combine their own `controller.signal` with any signal the caller passes (`anySignal`), so `revert()` rejects every pending wait. Without that, an element that appears after revert would still get changed on a page that was already put back.

**`revert()` order of operations:**

```ts
revert() {
  const c = controller;
  controller = new AbortController();          // fresh controller for later use
  c.abort(Object.assign(new Error("swapkit: variation was reverted"), { name: "SwapRevertedError" }));
  while (cleanups.length) {                    // newest first
    const undo = cleanups.pop() as () => void;
    try { undo(); } catch (err) { console.warn("swapkit: a cleanup failed, continuing", err); }
  }
  fired.clear();
  instances.delete(id);
}
```

1. Cancel pending waits first, so nothing is injected during or after the cleanup.
2. Run the undos newest first, each in its own `try`, so one bad cleanup cannot strand the rest.
3. Clear the `once` keys so the variation can be applied again.
4. Free the id.

**`antiFlicker` on the instance** registers the standalone function's `done` as an undo, so reverting also removes the hiding.

### 6.3 `src/dom.ts`

Six helpers, each returning what it changed and registering an undo.

| Helper | Change | Undo | Why it is written this way |
|---|---|---|---|
| `css` | Appends a `<style data-swap="id">` to `<head>`. | Removes the tag. | The marker makes leftover styles easy to find. |
| `insert` | Inserts one element at `beforebegin`, `afterbegin`, `beforeend` or `afterend`. | Removes the node. | Strings are parsed through a `<template>`, which does not execute scripts or load images while parsing. It must contain exactly one root element, so the undo has one node to remove. |
| `text` | Replaces content with text. | Puts the original child **nodes** back. | Saving `textContent` would lose inner markup such as `<b>`. Saving the nodes restores it exactly. Hypo's old runtime lost that markup. |
| `attr` | Sets or removes an attribute. | Restores the previous value, or removes the attribute if there was none. | Remembers `null` versus a string, so "had no attribute" is distinct from "had an empty one". |
| `classes` | Adds and removes class names. | Restores the whole `class` attribute. | Restoring the attribute is simpler and safer than reversing each add and remove, which breaks when two changes overlap. |
| `style` | Sets inline styles. | Restores the whole `style` attribute. | Same reasoning, and it means an element that had no `style` attribute ends without one. |

**The shared helper `restoreAttr`:**

```ts
function restoreAttr(el: Element, name: string, before: string | null): void {
  if (before === null) {
    el.getAttribute(name);        // force Chrome to write the attribute out first
    el.removeAttribute(name);
  } else el.setAttribute(name, before);
}
```

The extra `getAttribute` call is there because of a real bug found in Chrome by the e2e tests. Chrome writes the `style` attribute lazily after `el.style.setProperty()`. If the attribute is removed before anything has read it, Chrome can leave `style=""` behind, so the element no longer matches its original. Reading it first forces the write, and the removal then sticks. jsdom does not behave this way, so only the real-browser test catches it (see [section 8](#8-testing)).

**`MARK = "data-swap"`** is exported so `flicker.ts` uses the same marker. The value is the instance id, so you can tell which variation added a node: `[data-swap="sticky-atc"]`.

### 6.4 `src/wait.ts`

`waitFor(selector, opts)` resolves with the first matching element.

**How it works:**

1. Look now. If the element exists (and is visible, when `visible` is set), resolve immediately.
2. If the signal is already aborted, reject.
3. Otherwise start a `MutationObserver` on the root (or on `documentElement` when the root is the document) watching `childList` and `subtree`. On every mutation, look again.
4. Start a timeout that rejects with `swapkit: timed out after Nms waiting for "selector"`.
5. Whichever happens first calls `finish()`, which clears the timer, disconnects the observer and removes the abort listener. Nothing is left running.

**Why `MutationObserver` and not `setInterval`.** Polling every 10 ms keeps running whether or not anything changed, and it gives up silently after a fixed time. The observer only runs when the DOM changes, and the timeout rejects with a message the author can read.

**The `visible` option.** `isVisible` walks from the element up through its ancestors and returns false if any has the `hidden` attribute or `display: none`. `visibility: hidden` is checked on the element itself, because the property is inherited and checking it on ancestors would double-count. When `visible` is set the observer also watches `style`, `class` and `hidden` attribute changes, because an element can become visible without any node being added. This uses computed styles rather than layout, so it works in jsdom as well as in a browser.

#### `waitForGlobal`

`waitForGlobal(source, { timeout, signal })` resolves with a value that a script defines later, such as `jQuery` or `jQuery.fn.slick`. It was added after the slick recipe showed that waiting for jQuery or a plugin is something almost every variation does, and a helper copied into each variation did not stop on `revert()`.

- `source` is a dotted path from `window`, or a function returning the value. The path is walked key by key and stops at `null` or `undefined`. A function that throws counts as "not ready", so `() => window.convert.$` is safe.
- It resolves as soon as the value is **truthy**.
- **Why it polls.** A script appearing does not change the DOM, so a `MutationObserver` cannot see it. The code checks once at once, then every 50 ms with a chained `setTimeout`, until the timeout. A chained timeout is used, not `setInterval`, so a slow check cannot overlap the next one.
- `finish()` clears both timers and the abort listener, so nothing keeps running after it settles.
- The error message names the path, or "a custom check" for a function source.
- The instance version shares the same cancellation as `waitFor`, so `revert()` stops it.

**Cost.** About 0.2 KB gzipped. It is the only timer-based code in the library, which is why `waitFor` stays observer-based.

### 6.5 `src/bucket.ts`

`bucket(testId, split = [50, 50])` returns `"A"` to `"H"`.

**Order of decisions:**

1. Validate input. An empty id, more than eight variants, a negative weight, or weights that sum to zero throw a clear error.
2. **Forced letter.** If the URL has `?swap=testId:B` and `B` is in the split, return it **without saving**. Previews must not change a real visitor's assignment.
3. **Saved letter.** Read localStorage, then the cookie, then in-memory storage. If a valid saved letter is found, write it back to all three stores and return it.
4. **New assignment.** Pick by weighted random and write to all three stores.

**Why three stores.** localStorage is cleared by some browsers and blocked in some contexts. A cookie survives some of those cases. The in-memory map covers the case where both are blocked, so the visitor at least stays in one group for the page load. Writing back to all three keeps them in step, so a visitor who loses one store keeps their group.

**Why a saved letter is validated against the split.** If a test is changed from three variants to two, a saved `"C"` would no longer exist. It is ignored and the visitor is assigned again.

**The weighted pick:**

```ts
let roll = Math.random() * total;
for (let i = 0; i < split.length; i++) {
  if (roll < split[i]) { pick = i; break; }
  roll -= split[i];
}
```

Walks the weights, subtracting each from the roll until the roll falls inside one. `pick` starts at the last index so floating-point edge cases still choose a valid variant.

`_resetBucketMemory()` exists only so tests can clear the in-memory store between cases. It is not exported from `index.ts`.

### 6.6 `src/track.ts`

`sendTrack(name, data, callback, prefix = "swap_")` builds `{ event: prefix + name, ...data }` and sends it to four places:

| Destination | Condition |
|---|---|
| `window.dataLayer` | Always. It is created if missing, so an event fired before Google Tag Manager loads is not lost. |
| `gtag("event", name, data)` | Only when `window.gtag` is a function. |
| A `swap:track` event on `window` | Always, with the event in `detail`. |
| The `onTrack` callback | Only when one was given to `create()`. |

**Each destination is in its own `try`.** Analytics must never break a page, and one broken destination must not stop the others. A throwing `gtag` or callback is swallowed.

**`eventPrefix`.** The default `swap_` namespace is Swapkit's. The option exists because Hypo already sent `hypo_exposure` events, and renaming them would change what analytics receive. Hypo passes `eventPrefix: "hypo_"` and nothing changes for downstream reports.

The usual exposure event is sent by the author: `sk.track("exposure", { test, variant })`.

### 6.7 `src/flicker.ts`

`antiFlicker(css, { timeout = 1500 })` injects `<style data-swap="anti-flicker">` and returns `{ done }`.

**The failsafe is the point.** Hiding the page until a variation is ready removes the flash of the original, but if the variation never runs (a script error, a missing element), the page would stay hidden. So a timer removes the style after `timeout` milliseconds no matter what. `done()` clears the timer and removes the style early, and is safe to call more than once (a `finished` flag guards it).

The style goes into `document.head`, or `documentElement` if the head does not exist yet, so it can run very early.

**Trade-off.** The visitor sees a blank region for up to `timeout`. The failsafe bounds that. Keep the hidden area small (one section, not the whole page).

### 6.8 `src/shopify/`

Standalone helpers for Shopify's storefront. They do not use instances.

#### `cart.ts`

| Function | Request |
|---|---|
| `cart.get()` | `GET /cart.js` |
| `cart.add(items)` | `POST /cart/add.js`, then `GET /cart.js` |
| `cart.update(updates)` | `POST /cart/update.js` |
| `cart.change(line, quantity)` | `POST /cart/change.js` |

- **Root URL.** `window.Shopify?.routes?.root`, default `/`. Stores with a market or language prefix (such as `/en-ca/`) have a different root. A missing trailing slash is added.
- **Credentials.** Requests use `credentials: "same-origin"`. The cart lives in a cookie, so cookies are needed. No tokens, API keys or Storefront API are used. Everything goes through the Ajax API the theme itself uses.
- **`add` makes a second request.** `add.js` returns only the lines that were added, not the cart. Reading `/cart.js` afterwards means every method resolves to the full cart.
- **`change` takes a 1-based line.** That matches Shopify. A zero or non-integer line is rejected before any request is made.
- **Errors.** A failed request throws with Shopify's own message, for example `swapkit: cart/add.js failed (422): All 1 sold out`. A network failure and a non-JSON body are each wrapped in a readable message.
- **`onCartChange(fn, { events })`.** Calls `fn(cart)` after changes made through `shopify.cart` (a `swap:cart-changed` event on `window`) and when the theme dispatches `cart:updated`, `cart:refresh` or `cart:change` on the document. For a theme event the cart is fetched fresh. It returns an unsubscribe function. Dawn does not dispatch DOM cart events, so the free-shipping example watches the cart icon instead.

These calls change the visitor's real cart, so no undo is registered.

#### `product.ts`

`product.current()` reads the product on the page without a network request:

1. A product JSON script (`data-product-json`, `ProductJson-*` and similar).
2. `window.meta.product`.
3. `window.ShopifyAnalytics.meta.product`.

Each candidate is normalized by `normalize()`, which requires a numeric `id` and a `variants` array, coerces numeric strings, and returns `null` for anything else. Bad JSON is skipped and the search continues. On Dawn the data comes from `window.meta.product`, which has no `title`.

#### `currency.ts`

`currency.format(cents, { currency, locale })` divides by 100 and uses `Intl.NumberFormat`, so decimal places follow the currency (JPY none, BHD three). The currency defaults to `Shopify.currency.active`, then `USD`. The locale defaults to `Shopify.locale`, then the page's `lang`. Bad input throws a readable message.

### 6.9 `src/debug.ts` and `onMedia`

#### Debug logging

`isDebug()` is true when the page address has `?swap_debug=` with any value other than empty, `0` or `false`, or when `localStorage.swap_debug === "1"`. The address wins, so `?swap_debug=0` turns it off even when storage says on. Every read is in a `try`, so blocked storage or a missing location just means "off".

`debugLog(id, args)` prints `[swapkit:<id>] ...args` only when `isDebug()` is true. The check runs on each call rather than once at load, so switching it on in the console works without a reload. It is cheap: a URL lookup and one storage read.

`sk.log` is that function bound to the instance id. The instance also logs its own actions (created, `once` skipped, `track`, `waitFor` and `waitForGlobal` results, `onMedia` setup, and `revert` with the number of undos). That is the part that helps a variation author, because it shows what ran without adding any code.

**Why this design.** Variations run on live stores, so logging has to be off for visitors by default and switchable by the person debugging, in the page they are looking at. A URL flag does that with no tools. No secret key is needed, because the output contains nothing sensitive: ids, selectors and counts.

#### `onMedia(query, fn)`

Implemented inside `create()` in `swap.ts`, because it needs the instance's undo list:

1. Validate the query is a non-empty string.
2. `window.matchMedia(query)` and add a `change` listener that calls `fn(event.matches)` inside a `try`, so one failing callback does not break later changes.
3. Register the removal as an undo **before** the first call, so a first call that throws still leaves nothing behind after `revert()`.
4. Call `fn(mq.matches)` once, immediately.
5. Return a `stop` function guarded by a flag, so calling it twice is safe.

**Why it takes a query string.** A string such as `(max-width: 749px)` already says `min` or `max` and can express anything a media query can (orientation, `prefers-reduced-motion`). A `(width, "max")` pair would be less general and no shorter.

**Why it exists as a helper.** Switching markup at a breakpoint is common in variations. Without a helper, each author writes the listener and has to remember to remove it, which is the mistake `revert()` is meant to prevent.

### 6.10 `src/script.ts`

`sk.script(src, { timeout, integrity })` is the script counterpart of `css`. `loadScript()` builds the tag, and the instance in `swap.ts` adds a cache and cleanup.

**How it works**

1. Validate the URL.
2. Create the tag with `document.createElement("script")`, set `src`, and mark it `data-swap="<id>"`. When an `integrity` hash is given, also set `integrity` and `crossOrigin = "anonymous"`, which a Subresource Integrity check requires.
3. Resolve on `load`. Reject on `error` with `swapkit: could not load script <url> (blocked, missing or offline)`. Reject on timeout with a message naming the URL and the time. Reject with `SwapRevertedError` if the instance is reverted first. Every failure path removes the tag.
4. Register `el.remove()` as an undo and append the tag to the head.

The instance keeps a `Map` from URL to promise, so asking again returns the same promise and adds one tag. A failed load is removed from the map so a later call can try again. `revert()` clears the map.

**Why `createElement`.** A `<script>` parsed from an HTML string (for example through `insert`) is marked "already started" by the browser and never runs. Only an element created with `createElement` executes. This is a quiet failure that is easy to hit, so a dedicated helper removes it.

**Why a URL, and why `js` is separate.** Loading a URL is allowed wherever that host is allowed. Running a string of code needs an inline `<script>`, which strict Content Security Policies block, so it is a separate helper (`sk.js`, below) that fails with a clear error when a page forbids it.

**What revert cannot do.** Removing the tag does not unload code that already ran. The loaded library stays defined on the page. That is harmless, and the docs say to check for a library before loading it again.

**What it does not do.** It does not check whether the library is already on the page, because there is no general way to know which global a file defines. Loading a second copy of a library such as jQuery can break the page, so the author checks first (`if (!$.fn.slick)`).

#### `sk.js(code)` (`runInline`)

The counterpart of `css`, for JavaScript. It exists for variations where the JavaScript arrives as a string, most often the code that makes the buttons in inserted HTML work.

1. Validate that `code` is a non-empty string.
2. Build a `<script data-swap="<id>">` with `createElement` and set its `textContent` to `(function(){ <code> })();` followed by one line that sets `data-swap-ran` on `document.currentScript`. The function wrapper keeps variables out of the page.
3. While appending the tag, listen for `window`'s `error` event. A script that throws reports the error there, not to the caller, so the helper captures it and rethrows it to the author.
4. After appending, check for the `data-swap-ran` marker. A page whose Content Security Policy blocks inline scripts adds the tag but never runs it, and also reports nothing synchronously, so the missing marker is how Swapkit knows. It then removes the tag and throws `swapkit: js() code did not run. The page's Content Security Policy probably blocks inline scripts`.
5. Register `el.remove()` as the undo.

**What its undo cannot do.** Removing a `<script>` tag does not undo what the code did, which is unlike `css`. The pattern that stays clean is wiring buttons inside HTML you inserted with `insert`, because revert removes that HTML and its listeners. The docs say so plainly.

**The rule it bends.** The project rule is never to use `eval`, `new Function` or inline handlers inside the library. `sk.js` is an explicit, author-triggered exception: the library never runs a string unless one is passed to it, and a policy that blocks it produces a clear error, not a silent failure.

## 7. Design decisions and trade-offs

| Decision | Why | Cost |
|---|---|---|
| An instance per variation (`create({ id })`) | Two variations cannot revert each other. Hypo's old runtime had one shared list. | One extra call at the top of a variation. The default `swap` instance covers the simple case. |
| `create()` returns the live instance for an id | A script loaded twice is harmless. | An id must be unique per variation, or two variations would share state. |
| Restore whole attributes for `class` and `style` | Reversing individual adds and removes breaks when changes overlap. | A third party that changes the same attribute between apply and revert would be overwritten on revert. |
| Keep child nodes for `text` | Inner markup comes back exactly. | The saved nodes stay referenced until revert. |
| `MutationObserver`, not polling, for elements | No idle cost, readable timeout. | The observer sees every DOM change on busy pages. It stops as soon as the wait ends. |
| Debug logging off unless `?swap_debug=1` or `localStorage.swap_debug` | Visitors never see logs, and the person debugging can switch it on in the page they are looking at. | The check runs on each log call. It is a URL lookup and one storage read. |
| `onMedia` takes a media query string | Covers any media query, not only widths. | The author writes the query. |
| `script` takes a URL, and `js` takes code, as two helpers | `script` works wherever the host is allowed. Only `js` can be blocked by a Content Security Policy. | Two names to learn: `css`, `js` (a string) and `script` (a file). |
| Polling for `waitForGlobal` only | Nothing can be observed when a script defines a global. | A check every 50 ms until the timeout. It is capped and stops on revert. |
| Reject pending waits on revert | Nothing is injected after the page is put back. | Code that awaits a wait must handle `SwapRevertedError`. The recipes show this. |
| Always-on timeout for `antiFlicker` | A bug cannot leave a blank page. | Visitors may see the original after the timeout if the variation is slow. |
| Three storage layers in `bucket` | Sticky even with blocked storage. | Slightly more code, and the cookie is a small extra write. |
| Forced letters are never saved | Previewing does not change real assignments. | You cannot "pin" a preview. |
| Event names prefixed `swap_`, with `eventPrefix` | Namespaced, and migratable without breaking analytics. | A caller that changes the prefix must tell its analytics team. |
| `data-swap="<id>"` on everything added | Leftovers are easy to find and remove, and tests can count them. | None. |
| No `eval`, `new Function` or inline handlers, except the opt-in `sk.js` | The library never runs a string as code on its own, so it is safe under strict Content Security Policies. `sk.js` only does so when the author passes a string. | `sk.js` can be blocked by a page's policy, and it reports that. |
| Same-origin cookies, no tokens for the cart | Uses the same Ajax API as the theme. No secrets in a page script. | Only works on the store's own domain. |
| No runtime dependencies | Small, no supply chain. | Small helpers are written by hand and need tests. |

## 8. Testing

### Two layers, and why both

| Layer | Tool | Where | What it proves |
|---|---|---|---|
| Unit | Vitest + jsdom | `test/unit/` | Logic and every undo path, fast, with fake timers and mocked `fetch`. |
| End to end | Playwright + Chrome | `test/e2e/` | The same behaviours in a real browser with real layout, real storage and cookies, and real `fetch`. |

jsdom is a simulation. It has no layout, and it does not reproduce browser quirks. The Chrome run found a real bug that all 67 unit tests missed (the stray `style=""` described in [6.3](#63-srcdomts)). That is the reason the second layer exists.

### Unit tests (`test/unit/`)

| File | Covers |
|---|---|
| `dom.test.ts` | The undo of every helper, including an element with no `style` or `class` attribute, stacked changes to one element, `once`, `onRevert` order, a cleanup that throws, and two instances not reverting each other. |
| `js-run.test.ts`, `js-blocked.test.ts` | `sk.js` runs the code, wires inserted buttons and loses the wiring with the HTML, keeps variables out, rethrows errors, leaves effects after revert, rejects bad input, and reports a blocked script. The blocked case runs in a jsdom that does not execute scripts. |
| `script.test.ts` | The tag and its marker, load, error, timeout and revert paths, one tag for the same URL, retry after failure, integrity, and a missing URL. |
| `log-media.test.ts` | `sk.log` silent by default, switched on by the address or by storage, the address winning, blocked storage, the library's own log lines, `onMedia` first call and changes, `stop()`, revert, a throwing callback, and a bad query. |
| `waitglobal.test.ts` | Resolve now, later and by dotted path, a throwing function, timeout messages, abort, bad input, timers cleaned up, and cancellation on revert. |
| `wait.test.ts` | Resolve now and later, timeout message (fake timers), `root`, `visible`, abort signals, observer disconnect, and cancellation on revert. |
| `bucket.test.ts` | Weighted split, stickiness, cookie fallback, blocked storage and cookies, URL forcing, invalid forced and saved letters, and input errors. |
| `track.test.ts` | `dataLayer` creation and append, `gtag`, the window event, the callback, isolation of failing destinations, and the custom prefix. |
| `flicker.test.ts` | Removal on `done()`, removal after the default and custom timeouts (checked at 1499 versus 1501 ms), double `done()`, and removal on revert. |
| `shopify.test.ts` | Each cart request (URL, method, body, cookies, no auth header), root URL variants, error messages, `onCartChange`, `product.current` sources, and `currency.format` for USD, EUR, JPY, GBP and CAD. |

Fake timers (`vi.useFakeTimers()`) make the timeout tests instant and exact. `fetch` is replaced with `vi.stubGlobal`.

### End-to-end tests (`test/e2e/browser.spec.ts`)

The tests serve `test/e2e/fixtures/product.html` and the built `dist/swapkit.iife.js` from a fake `https://fixture.test` origin using `page.route`. That gives real storage and cookies without running a server, and it loads the same file a testing tool would paste.

The fixture page can imitate awkward theme behaviour from its query string: `?late=400` renders an element after 400 ms, and `?rerender=150` replaces the target element every 150 ms, three times.

Every test also fails on any console or page error, so a silent exception cannot pass.

Highlights:

- All six DOM helpers applied, then the **whole page HTML compared before and after** revert.
- A bare element ends with no `style` or `class` attribute (the Chrome bug).
- A page that re-renders its target: the variation re-applies, and `revert()` cleans up everything.
- A pending `waitFor` does not inject after revert.
- `bucket` sticky across reloads, forced with the URL, sticky with `localStorage` blocked, and both groups seen across fresh visitors.
- `antiFlicker` really hides the element (checked with computed opacity) and the failsafe shows it again.
- `waitForGlobal` resolves when a script defines the global later, times out readably, and stops on revert.
- `js` wires inserted buttons and reverts with the HTML, rethrows a script's error, and reports a page policy that blocks inline scripts (tested with a real `Content-Security-Policy` header).
- `script` loads and runs a real script, runs it once when asked twice, rejects readably for a missing file, and removes its tag on revert.
- `onMedia` follows real viewport changes and stops on revert, and `log` prints only with `?swap_debug=1`.
- Cart calls go to the right endpoints with the shop's cookie and no auth header, using intercepted routes.

The e2e tests use the Chrome already installed on the machine (`channel: "chrome"`), so no browser is downloaded. They run only where Chrome is installed, which is why they are not part of plain `npm run check`.

### Writing a new test

1. Add the unit test first. Assert both the change **and** that `revert()` restores the original.
2. If the behaviour touches layout, storage, cookies or `fetch`, add an e2e test too.
3. For anything timer-based, use fake timers in unit tests and a short real timeout in e2e tests.
4. Run `npm run check:all` before committing.

## 9. The Dawn examples

`examples/` holds three variations, each one `variation.js`, written against Dawn 14 and checked on a live Dawn store.

| Example | Idea | Swapkit features used |
|---|---|---|
| `dawn-sticky-atc` | A bar appears when the real Add to cart button scrolls off screen. Its button clicks the real one. | `waitFor` (with `visible`), `css`, `insert`, `onRevert`, `once`, `track` |
| `dawn-trust-badges` | A row of badges under the button. | `waitFor`, `css`, `insert`, `track` |
| `dawn-free-shipping-bar` | A progress line at the top of the product info. | `insert`, `shopify.cart.get`, `shopify.onCartChange`, `shopify.currency.format`, `onRevert` |

**Design choices worth knowing:**

- None of them edits a theme file. They change the page in the visitor's browser only.
- The sticky bar clicks the real button so variant choice and the theme's own add-to-cart behaviour stay untouched.
- The styles use Dawn's CSS variables (`--color-background`, `--color-foreground`), so they follow the store's colors.
- The free-shipping bar watches the cart icon with a `MutationObserver` because Dawn does not dispatch DOM cart events.
- Each example catches errors from its `waitFor` and calls `revert()` unless the error is a `SwapRevertedError`, so a failed variation does not stay half applied.
- The badge text and the $75 threshold are placeholders. Replace them with what the shop really promises.

**Things found on a live store:** Dawn's `.product__title` contains extra hidden text (so the sticky bar reads the inner `h1`), and a third-party reviews popup can cover the sticky bar (give the bar a higher `z-index` or move the popup).

`scripts/screenshots.mjs` regenerates the README images: it opens a product page, takes a before screenshot, injects the library and an example, takes an after screenshot, then reverts and confirms no `data-swap` nodes remain.

## 10. How Hypo uses Swapkit

Hypo generates variations with AI and needs a runtime to run them in three places: its validation browser, its preview, and the exported snippet. It now uses Swapkit's IIFE as that runtime.

**Flow:**

```
swapkit repo: npm run build  →  dist/swapkit.iife.js
hypo repo:    npm run sync:swapkit  →  src/runtime/swapkit.generated.ts
              hypo-runtime.ts joins:  swapkit IIFE  +  compatibility layer  →  RUNTIME_SOURCE
```

`scripts/sync-swapkit.mjs` (in the Hypo repo) copies the build into a generated TypeScript file, which is committed so Hypo builds without Swapkit present.

**The compatibility layer** (a small string in Hypo's `hypo-runtime.ts`) keeps everything already built on `window.hypo` working:

- `window.hypo` is the Swapkit instance plus `events` and `__v`, with the same helper names, so generated code that uses `h.*` is unchanged.
- `create({ id: "hypo", eventPrefix: "hypo_" })` keeps events named `hypo_exposure` and so on, so analytics see no change.
- `?hypo=testId:B` still forces a group, alongside `?swap=`.
- A visitor's existing `hypo_<id>` assignment is copied into Swapkit's key, and the old key is kept in step, so rolling back to the old runtime would not reshuffle visitors.
- Hypo's `hypo:track` window event is still dispatched from the `onTrack` callback.

**What changed on purpose:** the marker on injected nodes is `data-swap="hypo"` instead of `data-hypo`, so Hypo's revert fingerprint counts `[data-swap]`. The timeout error text changed to Swapkit's wording.

**The gate.** Hypo's eval is the regression test for this swap. It ran at 95% (38 of 40) before and 95% (38 of 40) after, with the hard cases unchanged at 8 of 10.

## 11. Extending Swapkit

### Add a new undoable DOM helper

1. Add it to `createDom` in `dom.ts`. Capture the "before" state **before** changing anything.
2. Make the change, then `register(() => restore)`.
3. If you add or change an attribute, use `restoreAttr` for the undo.
4. Mark any node you add with `MARK` set to the instance id.
5. Add the method to the `Swap` interface in `swap.ts`. It is spread in automatically through `...createDom(id, register)`.
6. Unit test the change **and** the revert, including the case where the thing did not exist before.
7. Add an e2e test that compares the whole page HTML before and after revert.
8. Document it in `API.md`.

### Add a new Shopify helper

Add it under `src/shopify/`, export it through `shopify/index.ts`, and test it against a mocked `fetch` in `test/unit/shopify.test.ts` and an intercepted route in the e2e suite. Decide whether it changes server state. If it does, say so in the docs, because it cannot be reverted by removing DOM nodes.

### Change an event name or storage key

These are visible to analytics and to returning visitors. Treat them as a migration: keep reading the old value, keep writing the old value for a release, and write a note for whoever owns the reports. The Hypo shim is the worked example.

### Keep the size budget

Run `npm run build` after any change. If the size check fails, look for code that can be shared before raising the limit.

## 12. Release checklist

- [ ] `npm run check:all` passes.
- [ ] The size check passes (IIFE under 5 KB gzipped).
- [ ] The version in `package.json` is correct (bump it for every release: new features are a minor version, fixes a patch).
- [ ] `npm pack --dry-run` lists only `dist`, `docs/*.md`, `README.md`, `LICENSE` and `package.json`, with no stale files.
- [ ] The README's images and links work on the npm page (they need absolute URLs once the repository address is known).
- [ ] `repository`, `author` and `keywords` are set in `package.json`.
- [ ] The employment check from the project brief is done.
- [ ] You are logged in to npm, and `npm view swapkit` still returns "not found" (or you are using a scoped name).
- [ ] After a release, update Hypo with `npm run sync:swapkit` in the Hypo repo, re-run its checks and its eval, and require the pass rate not to drop.

## 13. Known limits

- **Chrome only in the e2e tests.** The code uses standard APIs, but other browsers are not covered by tests.
- **`onCartChange` theme event names are a best guess.** `cart:updated`, `cart:refresh` and `cart:change` are common conventions that a theme may or may not use. Dawn does not use them.
- **Product JSON selectors are a best guess** for older themes. On Dawn, `product.current()` falls back to `window.meta.product`.
- **JPY and other zero-decimal currencies.** `currency.format` divides by 100, which is Shopify's convention for integer prices. Check it against a real zero-decimal cart before relying on it.
- **Cart calls change the real cart** and are not undone by `revert()`.
- **Restoring whole `class` and `style` attributes** overwrites any change a third party made to the same attribute between apply and revert.
- **`once` marks a key as used before the function finishes.** If an async function passed to `once` fails, the key stays used until `revert()`.
- **An instance object still works after `revert()`**, but its id is no longer in the registry, so `create()` with that id returns a new instance.
- **The default instance is created at import time.** It is cheap, but it is a side effect.
- **Third-party widgets** can sit on top of an injected element. Check z-index and position on the real store.

## 14. Glossary

| Term | Meaning |
|---|---|
| Variation | The changed version of a page shown to part of the visitors. |
| Control / original | The unchanged page. Group `A` by convention. |
| Bucket | The group a visitor is assigned to, `A` to `H`. |
| Exposure | The moment a visitor is counted as part of a test. Sent as `swap_exposure`. |
| Undo list | The per-instance stack of cleanups that `revert()` runs. |
| Instance | The object returned by `create({ id })`. One per variation. |
| IIFE | An immediately invoked function bundle you can paste into a page. It defines the global `swapkit`. |
| Dawn | Shopify's default free theme. The examples are written for it. |
| Anti-flicker | Hiding part of the page until the variation is ready, to avoid a flash of the original. |
| `data-swap` | The attribute on everything Swapkit adds. Its value is the instance id. |
