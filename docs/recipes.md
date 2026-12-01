# Recipes

Short patterns for common variations. Each assumes `const sk = swapkit.create({ id: "..." })`.

## Wait for an element, then change it

```js
sk.once("build", async () => {
  const title = await sk.waitFor(".product__title h1", { timeout: 8000 });
  sk.text(title, "Best seller");
});
```

`once` stops a re-run from doing it twice. `waitFor` handles an element that renders late.

## Add a banner and remove it cleanly

```js
const sk = swapkit.create({ id: "banner" });
sk.css(".swap-banner { padding: 1rem; text-align: center }");
sk.insert(document.body, "afterbegin", '<div class="swap-banner">Free returns</div>');

// later
sk.revert();   // style and banner are gone
```

## Revert if something goes wrong

```js
sk.once("build", async () => {
  try {
    const el = await sk.waitFor(".price", { timeout: 3000 });
    sk.style(el, { fontWeight: "700" });
  } catch (err) {
    console.error(err);
    sk.revert();          // visitors never see a half-applied change
  }
});
```

## A listener that is removed on revert

```js
const onClick = () => sk.track("click");
button.addEventListener("click", onClick);
sk.onRevert(() => button.removeEventListener("click", onClick));
```

## Show a variation to half of visitors and report it

```js
const variant = sk.bucket("sticky-atc");            // "A" or "B", sticky
sk.track("exposure", { test: "sticky-atc", variant });
if (variant !== "B") return;
// ...apply the change here
```

Preview each side with `?swap=sticky-atc:B` or `?swap=sticky-atc:A`. A forced letter is not saved.

An uneven split uses weights: `sk.bucket("sticky-atc", [20, 80])`.

## Hide the original while the variation loads

```js
const flicker = sk.antiFlicker(".product-form__buttons { opacity: 0 !important }", { timeout: 1200 });
sk.waitFor(".product-form__buttons").then((el) => {
  sk.classes(el, { add: ["swap-ready"] });
  flicker.done();
});
```

If the variation never gets there, the hiding still disappears after 1200 ms.

## Keep a variation alive when the theme re-renders it

Some sections replace their element. Re-apply when the node changes, and let `revert()` stop it:

```js
let current = null;
const apply = () => {
  const el = document.getElementById("target");
  if (!el || el === current) return;
  current = el;
  sk.text(el, "Variation text");
};
apply();
const observer = new MutationObserver(apply);
observer.observe(document.body, { childList: true, subtree: true });
sk.onRevert(() => observer.disconnect());
```

## Read the cart and show a total

```js
const cart = await swapkit.shopify.cart.get();
sk.insert(el, "beforeend", `<p>Total: ${swapkit.shopify.currency.format(cart.total_price)}</p>`);
```

## React to cart changes

```js
const stop = swapkit.shopify.onCartChange((cart) => render(cart));
sk.onRevert(stop);
```

If the theme does not dispatch cart events, watch the cart icon and call `shopify.cart.get()`. `examples/dawn-free-shipping-bar` shows this.

## Change the page at a breakpoint

For styling only, put a media query in `css()` and you are done. Revert removes the style tag:

```js
sk.css("@media (max-width: 749px) { .product-form__buttons { position: sticky; bottom: 0 } }");
```

When the change needs different markup per screen size, use `onMedia`:

```js
let bar = null;

sk.onMedia("(max-width: 749px)", (isMobile) => {
  if (isMobile && !bar) {
    bar = sk.insert(document.body, "beforeend", '<div class="swap-bar">Add to cart</div>');
  } else if (!isMobile && bar) {
    bar.remove();      // the undo registered by insert() is harmless if the node is already gone
    bar = null;
  }
});
```

It runs once with the current screen size, then again whenever the size crosses the breakpoint. `revert()` stops it, so the listener cannot outlive the variation.

## See what a variation is doing

Add `?swap_debug=1` to the page address (or run `localStorage.swap_debug = "1"` in the console) and open the browser console. Swapkit prints what it does for each variation, for example:

```
[swapkit:gallery] created
[swapkit:gallery] waitForGlobal "jQuery" found
[swapkit:gallery] waitFor ".product__media-wrapper" found
[swapkit:gallery] revert: running 4 undos
```

Add your own lines with `sk.log("slides built", count)`. Nothing is printed for visitors who have not switched it on, so you can leave `sk.log` calls in the shipped variation.

## Add HTML with working buttons

CSS goes in `css`, HTML in `insert`, and the JavaScript that makes the buttons work in `js`:

```js
sk.css(".swap-qty button { padding: .6rem 1rem }");
sk.insert(target, "afterend", `
  <div class="swap-qty">
    <button id="swap-minus">-</button> <span id="swap-n">1</span> <button id="swap-plus">+</button>
  </div>`);

sk.js(`
  var n = 1;
  document.getElementById("swap-plus").addEventListener("click", function () {
    document.getElementById("swap-n").textContent = String(++n);
  });
  document.getElementById("swap-minus").addEventListener("click", function () {
    if (n > 1) document.getElementById("swap-n").textContent = String(--n);
  });
`);
```

`sk.revert()` removes the HTML, and the buttons' listeners go with it, so nothing is left running. This is the clean case for `sk.js`.

If the logic is already in your variation, skip `sk.js` and attach the listeners directly:

```js
const plus = document.getElementById("swap-plus");
const onPlus = () => { /* ... */ };
plus.addEventListener("click", onPlus);
sk.onRevert(() => plus.removeEventListener("click", onPlus));
```

That version also works on pages whose Content Security Policy blocks inline scripts. `sk.js` throws a clear error there.

## Load a library only when it is needed

```js
sk.once("build", async () => {
  const $ = await sk.waitForGlobal("jQuery");
  if (!$.fn.slick) {                                   // never load a library that is already there
    await sk.script("https://cdn.jsdelivr.net/npm/slick-carousel@1.8.1/slick/slick.min.js", { timeout: 8000 });
  }
  // ...use $.fn.slick
});
```

`sk.script` resolves once the script has run. If it cannot load, it rejects with a clear message, so wrap it in the same `try` and `revert()` as the rest of the variation. See "Samples for `sk.script`" in [API.md](API.md) for loading in order, in parallel, and with an integrity hash.

## A slick carousel (or any jQuery plugin)

Many testing tools and older themes already load jQuery. Dawn does not, so check first. The recipe has four parts: wait for jQuery with `waitForGlobal`, load the plugin if it is missing, build the carousel, and tear it down on revert.

```js
const sk = swapkit.create({ id: "gallery" });

sk.once("build", async () => {
  try {
    const $ = await sk.waitForGlobal("jQuery");

    if (!$.fn.slick) {
      await sk.script("https://cdn.jsdelivr.net/npm/slick-carousel@1.8.1/slick/slick.min.js");
      sk.insert(document.head, "beforeend",
        '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/slick-carousel@1.8.1/slick/slick.css">');
    }

    const anchor = await sk.waitFor(".product__media-wrapper");
    const gallery = sk.insert(anchor, "beforebegin",
      '<div class="swap-gallery"><div>One</div><div>Two</div><div>Three</div></div>');

    $(gallery).slick({ infinite: true, arrows: true, slidesToShow: 1 });
    sk.onRevert(() => $(gallery).slick("unslick"));   // undo what the plugin did to the DOM
  } catch (err) {
    if (err && err.name !== "SwapRevertedError") {
      console.error(err);
      sk.revert();
    }
  }
});
```

Things to know:

- A plugin changes the DOM in ways Swapkit cannot see, so register its own teardown with `onRevert`. `unslick` is slick's. Other plugins have a `destroy` or similar.
- `sk.script` loads the plugin, and removes its tag on revert.
- The undo list runs newest first, so `unslick` (registered last) runs before the gallery node and the stylesheet are removed. That is the order you want.
- A script that has been loaded stays loaded after revert. Removing its tag does not unload the code. That is harmless, and the next run finds `$.fn.slick` and skips loading it again.
- Pin the CDN version, as in the URLs above.

## Two variations on one page

```js
const a = swapkit.create({ id: "sticky-atc" });
const b = swapkit.create({ id: "trust-badges" });
a.revert();   // trust-badges stays applied
```
