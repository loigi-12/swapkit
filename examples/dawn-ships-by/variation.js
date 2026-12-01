/* "Order today, ships by <date>" under the price on Dawn product pages.
   Shows sk.script: it loads the small day.js library from a CDN, only if the page does not have it yet,
   then uses it to work out the date. The three-day estimate and the wording are placeholders. Use your real dispatch time.
   Nothing in the theme is edited. sk.revert() removes the line and the script tag. */
(function () {
  if (!/\/products\//.test(location.pathname)) return;
  var DAYS_TO_SHIP = 3;
  var DAYJS_URL = "https://cdn.jsdelivr.net/npm/dayjs@1.11.13/dayjs.min.js";
  var sk = swapkit.create({ id: "ships-by" });

  sk.once("build", function () {
    sk.waitFor(".product__info-container .price", { timeout: 8000 }).then(function (price) {
      // Never load a library that is already on the page.
      return (window.dayjs ? Promise.resolve() : sk.script(DAYJS_URL, { timeout: 8000 })).then(function () {
        sk.css(".swap-ships{margin:.8rem 0 0;font-size:1.4rem}");
        var date = window.dayjs().add(DAYS_TO_SHIP, "day").format("dddd, MMM D");
        sk.insert(price, "afterend", '<p class="swap-ships">Order today, ships by <strong>' + date + "</strong></p>");
        sk.track("exposure", { test: "ships-by", variant: "B" });
      });
    }).catch(function (err) {
      if (err && err.name !== "SwapRevertedError") { console.error(err); sk.revert(); }
    });
  });
})();
