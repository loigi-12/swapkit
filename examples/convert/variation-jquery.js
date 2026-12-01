/* Swapkit variation template for a variation that needs jQuery, for example to start a jQuery plugin.
   jQuery may be the page's own (window.jQuery) or the testing tool's copy (window.convert.$). This waits for either.
   Paste it into the variation's custom JavaScript. Change the settings, then write your change in build().
   Needs Swapkit 0.2.0 or newer, because it uses sk.waitForGlobal. */
(function () {
  // ===== Settings ===========================================================================
  var VARIATION_ID = "pdp-note-v1";              // unique for every variation
  var TARGET = ".product-form__buttons";         // the element the change attaches to
  var SWAPKIT_URL = "https://cdn.jsdelivr.net/npm/swapkit@0.2.0/dist/swapkit.iife.js";

  // ===== Your change ========================================================================
  async function build(sk) {
    // Resolves with whichever jQuery shows up first. A missing `convert` just means "not there yet".
    var $ = await sk.waitForGlobal(function () {
      return window.jQuery || (window.convert && window.convert.$);
    }, { timeout: 8000 });

    var target = await sk.waitFor(TARGET, { timeout: 8000 });

    sk.css(".swap-note{margin:1rem 0 0;padding:.8rem 1.2rem;border:1px solid currentColor;cursor:pointer}");
    var note = sk.insert(target, "afterend", '<div class="swap-note">Free returns. Tap to hide.</div>');

    // jQuery changes the page in ways Swapkit cannot see, so give it an undo.
    var onClick = function () { $(note).slideUp(150); };
    $(note).on("click", onClick);
    sk.onRevert(function () { $(note).off("click", onClick); });

    // A plugin needs its own teardown too, for example:
    //   $(note).slick({ ... });
    //   sk.onRevert(function () { $(note).slick("unslick"); });
  }

  // ===== Runner (usually no need to edit) ===================================================
  function run() {
    var sk = swapkit.create({ id: VARIATION_ID });   // the same instance if the tool runs this code twice
    sk.once("build", function () {
      build(sk).catch(function (err) {
        if (err && err.name === "SwapRevertedError") return;   // reverted on purpose, nothing to report
        console.error(err);
        sk.revert();                                           // never leave a half-applied change
      });
    });
  }

  if (window.swapkit) return run();                // already loaded, for example by another variation
  if (window.__swapkitQueue) {                     // another copy of this code is already loading it
    window.__swapkitQueue.push(run);
    return;
  }
  var queue = (window.__swapkitQueue = [run]);
  var script = document.createElement("script");
  script.src = SWAPKIT_URL;
  script.onload = function () {
    window.__swapkitQueue = null;
    queue.forEach(function (fn) { fn(); });
  };
  script.onerror = function () {
    window.__swapkitQueue = null;
    console.error("Swapkit could not be loaded from " + SWAPKIT_URL);
  };
  document.head.appendChild(script);
})();
