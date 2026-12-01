/* Swapkit variation template for a testing tool that does NOT give your code a variation id.
   The id is made from the variation's own code, so you do not have to invent or maintain one.
   Paste this into the variation's custom JavaScript. Change the two settings, then write your change in build().
   Needs Swapkit 0.1.0 or newer (the address below pins 0.2.0). It loads Swapkit from the CDN once, then runs the variation. */
(function () {
  // ===== Settings ===========================================================================
  // There is no id to set. It is made from build() below, see idFromCode().
  var TARGET = ".product-form__buttons";         // the element the change attaches to
  var SWAPKIT_URL = "https://cdn.jsdelivr.net/npm/swapkit@0.2.0/dist/swapkit.iife.js";

  // ===== Your change ========================================================================
  // Everything you change goes through `sk`, so sk.revert() can put the page back exactly as it was.
  async function build(sk) {
    var target = await sk.waitFor(TARGET, { timeout: 8000 });

    sk.css(".swap-badges{display:flex;flex-wrap:wrap;gap:.8rem 1.6rem;margin:1.2rem 0 0;padding:0;list-style:none}");
    sk.insert(target, "afterend",
      '<ul class="swap-badges"><li>Secure checkout</li><li>Easy returns</li><li>Fast dispatch</li></ul>');

    // A listener or timer you add yourself needs its own undo:
    //   var onClick = function () { ... };
    //   target.addEventListener("click", onClick);
    //   sk.onRevert(function () { target.removeEventListener("click", onClick); });
  }

  // ===== Id (no need to edit) ===============================================================
  // The same code always gives the same id, so a tool that runs this code twice gets one instance and one change.
  // Two different variations have different code, so they get different ids and never revert each other.
  function idFromCode(fn) {
    var text = String(fn), hash = 5381;
    for (var i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    return "v" + (hash >>> 0).toString(36);
  }
  var VARIATION_ID = idFromCode(build);

  // ===== Runner (no need to edit) ===========================================================
  function run() {
    var sk = swapkit.create({ id: VARIATION_ID });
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
