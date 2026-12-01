# Using Swapkit with Convert (or VWO, Intelligems, and similar tools)

Swapkit does not create or run tests. A testing tool does that: it decides who sees which version, measures goals, and reports the result. Swapkit goes inside the variation's JavaScript and makes the page change safe to apply and safe to undo.

| Job | Done by |
|---|---|
| Who sees which version, targeting, goals, statistics | The testing tool |
| Making the change without breaking the page, and undoing it | Swapkit |

This guide uses Convert as the example. The menu names below are from memory, so check them in your own account. The same steps apply to other tools that let you add custom JavaScript to a variation.

## 1. Get Swapkit onto the page

Pick one of three setups.

| Setup | How | Good for | Watch out for |
|---|---|---|---|
| **Per variation, from the CDN** | The template in `examples/convert/variation.js` loads Swapkit itself, then runs. | Getting started. One file per variation. | One extra request before the variation runs. |
| **Once for the whole project** | Put the CDN `<script>` tag, or the contents of `dist/swapkit.iife.js`, in the tool's project-wide or global JavaScript. Variations then use the `swapkit` global. | Several tests on one site. | Every page loads it, even pages without a test. |
| **Pasted into each variation** | Join the library and your variation into one block: `cat dist/swapkit.iife.js my-variation.js > combined.js`. | A test that must not flash. No network request. | Each variation carries its own copy of the library. |

Pin the version in the CDN address (`swapkit@0.2.0`). Never use `@latest` in a live test.

## 2. Write the variation

Copy `examples/convert/variation.js` into the variation's custom JavaScript, then change:

1. `VARIATION_ID`: a unique name for this variation, such as `pdp-badges-v1`. Two variations on one page need different ids, or they share one undo list.
2. `TARGET`: the selector the change attaches to.
3. The body of `build(sk)`: your change.

The template already handles the awkward parts:

- It loads Swapkit once. If another variation (or a second copy of this code) is already loading it, it waits for that load instead of fetching a second copy. Two copies would each keep their own undo lists, and a revert would only clean one.
- `create()` returns the same instance if the tool runs the code twice, and `once("build", ...)` stops the change being applied twice.
- If anything fails, it logs the error and calls `sk.revert()`, so visitors never see a half-applied change.
- It stays quiet when the variation was reverted on purpose.

The tool runs this code only for visitors in that variation. The original needs no code.

### If your tool gives you no variation id

The `id` is only a name, chosen in your own code. Swapkit never reads one from Convert or any other tool. It needs a name that stays the same when the same code runs twice, and differs between two variations on one page.

You can invent one, as the template does (`"pdp-badges-v1"`). If you would rather not, use `examples/convert/variation-no-id.js`. It makes the id from the variation's own code:

```js
function idFromCode(fn) {
  var text = String(fn), hash = 5381;
  for (var i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return "v" + (hash >>> 0).toString(36);
}
var VARIATION_ID = idFromCode(build);   // for example "v12pineg"
```

- The same code always gives the same id, so a tool that runs it twice still gets one instance and one change.
- Two different variations have different code, so they get different ids and never revert each other.
- Editing the code changes the id. That is fine, because each page load starts fresh.

To revert one from the console during testing, you do not need to know the id. Everything Swapkit adds carries it as `data-swap`:

```js
var id = document.querySelector("[data-swap]").getAttribute("data-swap");
swapkit.create({ id: id }).revert();
```

Tested in Chrome: the same code run twice gave one change, two different variations were both applied, and reverting one left the other.

### If your variation needs jQuery

Plain changes (`css`, `insert`, `text`, `waitFor`) do not need jQuery, and Swapkit does not depend on it. Use jQuery only when your code does, for example to start a plugin such as slick.

jQuery can be the page's own (`window.jQuery`) or the testing tool's copy (`window.convert.$`). Convert only runs your code once its own script is on the page, so a plain check is often enough. When jQuery might arrive later, wait for either one with `waitForGlobal` (Swapkit 0.2.0 or newer):

```js
var $ = await sk.waitForGlobal(function () {
  return window.jQuery || (window.convert && window.convert.$);
}, { timeout: 8000 });
```

`examples/convert/variation-jquery.js` is a ready template. It waits for jQuery, builds the change, and removes the jQuery click handler on revert with `sk.onRevert`. A plugin needs its own teardown in the same way (`$(el).slick("unslick")`).

- If neither jQuery turns up before the timeout, the template logs `swapkit: timed out after 8000ms waiting for global a custom check`, reverts, and leaves nothing behind.
- `window.convert` and `convert.$` are the names used in the Convert-style template this guide was written alongside. I cannot confirm other properties on the Convert object, so nothing here depends on them.
- Outside the tool, for example when you paste the code into the browser console, `window.convert` does not exist. The `&&` stops that from throwing.

Tested in Chrome with three cases: the page's own jQuery arriving late, only `window.convert.$` available, and neither arriving.

## 3. What to skip when the tool runs the test

| Swapkit feature | With a testing tool |
|---|---|
| `bucket` | **Skip it.** The tool already splits traffic. A second split would fight with it. |
| `track` | Optional. The tool records its own goals. `track` only adds events to `window.dataLayer`, which is useful if you also want the test visible in GA4. |
| `antiFlicker` | Use with care. Most tools have their own anti-flicker snippet. Use Swapkit's only to hide a small area, and do not stack it on the tool's. |
| `waitFor`, `once`, `css`, `insert`, `text`, `attr`, `classes`, `style`, `onRevert`, `revert` | Use these. This is what Swapkit is for. |

## 4. Check it before you launch

1. Open the page in the tool's preview mode, or force the variation, and confirm the change appears.
2. Open the browser console and run `swapkit.create({ id: "pdp-badges-v1" }).revert()`, using your own id (or read it from a `data-swap` attribute, see above). The page should look exactly like the original, with no leftovers. Search the page for `data-swap`: nothing should be left.
3. Reload and test a slow connection if you can. In the per-variation CDN setup, the change waits for the library to download.
4. Check the console for errors, on desktop and on a phone width.
5. If the page re-renders (a variant change, a cart update), confirm the change is still correct afterwards. See the "theme re-renders" recipe in [recipes.md](recipes.md).

## 5. Common questions

**The tool shows the variation, but nothing changes.** The element may not exist yet or the selector may be wrong. The error in the console names the selector and the timeout (`swapkit: timed out after 8000ms waiting for ".x"`).

**The change appears twice.** Two variations share an id, or the code was pasted twice with different ids. Use one id per variation.

**Visitors see the original for a moment.** Expected with a CDN load. Use the pasted-in setup for tests where that matters.

**The tool changes the page after navigation without a reload.** Swapkit instances stay live until reverted. Revert the old variation when you leave the page it belonged to, then create the new one.

**Does Swapkit need jQuery?** No. Some tools expose their own copy of jQuery. If you use it, wait for it first. Use `sk.waitForGlobal("jQuery")` for that, which needs Swapkit 0.2.0 or newer.

## 6. Helpers added in 0.2.0

The template uses only what every version has. Swapkit 0.2.0 adds helpers that suit testing-tool work:

- `sk.waitForGlobal("jQuery")` waits for jQuery or a plugin, and also accepts a function such as `() => window.jQuery || window.convert.$`.
- `sk.onMedia("(max-width: 749px)", fn)` runs code at a breakpoint and stops on revert.
- `sk.log(...)` prints debug messages when the page address has `?swap_debug=1`.

See [API.md](API.md) for each.
