/* Free-shipping progress bar at the top of the product info on Dawn product pages.
   Reads the cart through swapkit.shopify and updates when the cart changes.
   Dawn does not dispatch DOM cart events, so the cart icon is watched for changes as well.
   Change THRESHOLD_CENTS to the shop's real free-shipping amount. Nothing in the theme is edited. */
(function () {
  if (!/\/products\//.test(location.pathname)) return;
  var THRESHOLD_CENTS = 7500;
  var sk = swapkit.create({ id: "free-shipping-bar" });

  sk.once("build", function () {
    sk.waitFor(".product__info-container", { timeout: 8000 }).then(function (info) {
      sk.css(
        ".swap-ship{margin:0 0 1.6rem;font-size:1.4rem}" +
        ".swap-ship__track{height:.6rem;margin-top:.6rem;background:rgba(var(--color-foreground),.12);border-radius:1rem;overflow:hidden}" +
        ".swap-ship__fill{height:100%;width:0;background:rgb(var(--color-foreground));transition:width .3s}" +
        "@media (prefers-reduced-motion:reduce){.swap-ship__fill{transition:none}}"
      );
      var bar = sk.insert(info, "afterbegin",
        '<div class="swap-ship" aria-live="polite"><div class="swap-ship__msg">&nbsp;</div>' +
        '<div class="swap-ship__track"><div class="swap-ship__fill"></div></div></div>');
      var msg = bar.querySelector(".swap-ship__msg");
      var fill = bar.querySelector(".swap-ship__fill");

      var render = function (cart) {
        var total = cart.total_price;
        var left = THRESHOLD_CENTS - total;
        fill.style.width = Math.min(100, (total / THRESHOLD_CENTS) * 100) + "%";
        msg.textContent = left > 0
          ? "You are " + swapkit.shopify.currency.format(left) + " away from free shipping"
          : "You have free shipping";
      };
      var refresh = function () { swapkit.shopify.cart.get().then(render, function () {}); };

      refresh();
      sk.onRevert(swapkit.shopify.onCartChange(render));          // changes made through swapkit
      var icon = document.getElementById("cart-icon-bubble");      // changes made by the theme's own button
      if (icon) {
        var mo = new MutationObserver(refresh);
        mo.observe(icon, { childList: true, subtree: true, characterData: true });
        sk.onRevert(function () { mo.disconnect(); });
      }
      sk.track("exposure", { test: "free-shipping-bar", variant: "B" });
    }).catch(function (err) {
      if (err && err.name !== "SwapRevertedError") { console.error(err); sk.revert(); }
    });
  });
})();
