# Changelog

All notable changes to Swapkit. Versions follow [semantic versioning](https://semver.org/): new features raise the minor version, fixes raise the patch.

## 0.3.0

Added
- `sk.js(code)`: run a string of JavaScript on the page, the counterpart of `css`. It runs in its own function, rethrows the code's errors, removes its tag on `revert()`, and reports a page whose Content Security Policy blocks inline scripts. What the code already did is not undone, so wire buttons inside HTML you inserted.
- `sk.script(src, opts)`: load an external script and resolve once it has run. The tag is removed on `revert()`. Supports `timeout` and a Subresource Integrity `integrity` hash.

Also in this release: two Dawn examples that use the new helpers (`dawn-size-help`, `dawn-ships-by`).

Size: the browser build is about 4.76 KB gzipped (limit 5 KB).

## 0.2.0

Added
- `waitForGlobal(source, opts)`, and `sk.waitForGlobal`: wait for a script to define a global such as `jQuery` or `jQuery.fn.slick`. Takes a dotted path or a function. Cancelled by `revert()`.
- `sk.onMedia(query, fn)`: call a function now and whenever a media query starts or stops matching. Stops on `revert()`.
- `sk.log(...args)`: debug messages, printed only when the page address has `?swap_debug=1` or `localStorage.swap_debug` is `"1"`. Swapkit also logs its own actions when debugging is on.
- `eventPrefix` option on `create()`, so a tool that already sends events under another name can keep it.
- Documentation: a developer guide, a guide for testing tools such as Convert with a copy-paste template, and new recipes for breakpoints, slick and debugging.

Changed
- The package now lists `repository`, `homepage`, `bugs`, `author` and `keywords`, and includes this changelog.
- The README uses absolute links, so its screenshots and links work on the npm page.

Size: the browser build is about 4.25 KB gzipped (limit 5 KB).

## 0.1.0

First release: the build clears `dist/` before it runs, the package includes the API reference, recipes and developer guide, and Chrome no longer leaves `style=""` behind when `style()` is reverted on an element that had none. Features: `waitFor`, `once`, `revert` and `onRevert`; the undoable DOM helpers `css`, `insert`, `text`, `attr`, `classes` and `style`; `create({ id })` with one undo list per variation; `bucket`, `track` and `antiFlicker`; and the `shopify` cart, product and currency helpers.
