/* Sticky add to cart for Dawn product pages.
   A bar sticks to the bottom of the screen once the real Add to cart button has scrolled out of view.
   Its button clicks the real one, so variant choice and the theme's own cart behaviour stay untouched.
   Nothing in the theme is edited. sk.revert() removes the bar and its listeners. */
(function () {
  if (!/\/products\//.test(location.pathname)) return;
  var sk = swapkit.create({ id: "sticky-atc" });

  sk.once("build", function () {
    sk.waitFor("product-form button[name='add']", { visible: true, timeout: 8000 }).then(function (realButton) {
      sk.css(
        ".swap-sticky{position:fixed;left:0;right:0;bottom:0;z-index:20;display:flex;gap:1.2rem;align-items:center;" +
        "justify-content:space-between;padding:1rem 1.6rem;background:rgb(var(--color-background));" +
        "border-top:1px solid rgba(var(--color-foreground),.15);transform:translateY(100%);transition:transform .2s}" +
        ".swap-sticky.is-on{transform:none}" +
        ".swap-sticky__name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
        ".swap-sticky__price{opacity:.75}" +
        "@media (prefers-reduced-motion:reduce){.swap-sticky{transition:none}}"
      );

      // Dawn's .product__title holds extra hidden text, so read the heading inside it.
      var titleEl = document.querySelector(".product__title h1") || document.querySelector(".product__title");
      var bar = sk.insert(document.body, "beforeend",
        '<div class="swap-sticky" role="region" aria-label="Quick add to cart">' +
          '<div><div class="swap-sticky__name"></div><div class="swap-sticky__price"></div></div>' +
          '<button type="button" class="button button--primary">Add to cart</button>' +
        "</div>");

      var name = bar.querySelector(".swap-sticky__name");
      var price = bar.querySelector(".swap-sticky__price");
      name.textContent = titleEl ? titleEl.textContent.replace(/\s+/g, " ").trim() : document.title;
      var refreshPrice = function () {
        var el = document.querySelector(".price .price-item--last");
        price.textContent = el ? el.textContent.trim() : "";
      };
      refreshPrice();

      var click = function () { realButton.click(); };
      bar.querySelector("button").addEventListener("click", click);
      sk.onRevert(function () { var b = bar.querySelector("button"); if (b) b.removeEventListener("click", click); });

      // Show the bar only while the real button is off screen.
      var io = new IntersectionObserver(function (entries) {
        refreshPrice();
        bar.classList.toggle("is-on", !entries[0].isIntersecting && entries[0].boundingClientRect.top < 0);
      });
      io.observe(realButton);
      sk.onRevert(function () { io.disconnect(); });

      sk.track("exposure", { test: "sticky-atc", variant: "B" });
    }).catch(function (err) {
      if (err && err.name !== "SwapRevertedError") { console.error(err); sk.revert(); }
    });
  });
})();
