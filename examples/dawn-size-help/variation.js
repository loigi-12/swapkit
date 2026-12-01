/* A "Need help with sizing?" toggle above the Add to cart button on Dawn product pages.
   Shows sk.css (the look), sk.insert (the HTML) and sk.js (the JavaScript that makes the button work).
   The help text is placeholder copy. Replace it with advice the shop really gives.
   Nothing in the theme is edited. sk.revert() removes the HTML, and the button's listener goes with it. */
(function () {
  if (!/\/products\//.test(location.pathname)) return;
  var sk = swapkit.create({ id: "size-help" });

  sk.once("build", function () {
    sk.waitFor(".product-form__buttons", { timeout: 8000 }).then(function (buttons) {
      sk.css(
        ".swap-help{margin:0 0 1.2rem}" +
        ".swap-help__toggle{background:none;border:0;padding:0;font:inherit;text-decoration:underline;cursor:pointer;color:inherit}" +
        ".swap-help__panel{margin:.8rem 0 0;padding:1rem 1.2rem;border:1px solid rgba(var(--color-foreground),.2);font-size:1.4rem}" +
        ".swap-help__panel[hidden]{display:none}"
      );

      sk.insert(buttons, "beforebegin",
        '<div class="swap-help">' +
          '<button type="button" class="swap-help__toggle" id="swap-help-toggle" aria-expanded="false" aria-controls="swap-help-panel">Need help with sizing?</button>' +
          '<div class="swap-help__panel" id="swap-help-panel" hidden>Between two sizes? Choose the larger one for a relaxed fit.</div>' +
        "</div>");

      try {
        // The JavaScript for the buttons we just inserted, as a string, like the CSS above.
        sk.js(
          'var toggle = document.getElementById("swap-help-toggle");' +
          'var panel = document.getElementById("swap-help-panel");' +
          'toggle.addEventListener("click", function () {' +
          '  var open = panel.hidden;' +
          '  panel.hidden = !open;' +
          '  toggle.setAttribute("aria-expanded", String(open));' +
          "});"
        );
      } catch (err) {
        // A store whose Content Security Policy blocks inline scripts: do the same in plain code, with its own undo.
        console.warn("sk.js was blocked, using addEventListener instead", err);
        var toggle = document.getElementById("swap-help-toggle");
        var panel = document.getElementById("swap-help-panel");
        var onClick = function () {
          var open = panel.hidden;
          panel.hidden = !open;
          toggle.setAttribute("aria-expanded", String(open));
        };
        toggle.addEventListener("click", onClick);
        sk.onRevert(function () { toggle.removeEventListener("click", onClick); });
      }

      sk.track("exposure", { test: "size-help", variant: "B" });
    }).catch(function (err) {
      if (err && err.name !== "SwapRevertedError") { console.error(err); sk.revert(); }
    });
  });
})();
