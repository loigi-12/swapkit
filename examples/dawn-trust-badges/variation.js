/* Trust badges under the Add to cart button on Dawn product pages.
   The badge text here is placeholder copy. Replace it with promises the shop really makes.
   Nothing in the theme is edited. sk.revert() removes the badges and their styles. */
(function () {
  if (!/\/products\//.test(location.pathname)) return;
  var sk = swapkit.create({ id: "trust-badges" });

  sk.once("build", function () {
    sk.waitFor(".product-form__buttons", { timeout: 8000 }).then(function (buttons) {
      sk.css(
        ".swap-badges{display:flex;flex-wrap:wrap;gap:.8rem 1.6rem;margin:1.2rem 0 0;padding:0;list-style:none;font-size:1.3rem}" +
        ".swap-badges li{display:flex;align-items:center;gap:.6rem}" +
        ".swap-badges svg{width:1.6rem;height:1.6rem;flex:none}"
      );
      var tick = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
      sk.insert(buttons, "afterend",
        '<ul class="swap-badges">' +
          "<li>" + tick + "Secure checkout</li>" +
          "<li>" + tick + "Easy returns</li>" +
          "<li>" + tick + "Fast dispatch</li>" +
        "</ul>");
      sk.track("exposure", { test: "trust-badges", variant: "B" });
    }).catch(function (err) {
      if (err && err.name !== "SwapRevertedError") { console.error(err); sk.revert(); }
    });
  });
})();
