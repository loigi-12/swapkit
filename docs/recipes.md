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

## Two variations on one page

```js
const a = swapkit.create({ id: "sticky-atc" });
const b = swapkit.create({ id: "trust-badges" });
a.revert();   // trust-badges stays applied
```
