import { expect, test } from "@playwright/test";
import { open, ORIGIN, serve } from "./helpers";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const swapkit: any;

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = await serve(page);
});
test.afterEach(() => {
  expect(errors, "no console or page errors").toEqual([]);
});

const html = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.outerHTML);

test.describe("revert", () => {
  test("puts the page back exactly, after every helper has been used", async ({ page }) => {
    await open(page);
    const before = await html(page);
    await page.evaluate(() => {
      const sk = swapkit.create({ id: "all" });
      const q = (s: string) => document.querySelector(s) as HTMLElement;
      sk.css(".price { font-weight: 700 }");
      sk.insert(q(".price"), "afterend", "<em>New badge</em>");
      sk.text(q(".product__title"), "Changed");
      sk.attr(q(".atc"), "aria-label", "Buy now");
      sk.classes(q(".plain"), { add: ["a", "b"] });
      sk.style(q(".plain"), { color: "red" });
      sk.style(q(".price"), { margin: "4px" });
    });
    expect(await html(page)).not.toBe(before);
    await page.evaluate(() => swapkit.create({ id: "all" }).revert());
    expect(await html(page)).toBe(before);
  });

  test("an element that had no style or class attribute ends without one", async ({ page }) => {
    await open(page);
    const out = await page.evaluate(() => {
      const sk = swapkit.create({ id: "attrs" });
      const el = document.getElementById("bare") as HTMLElement;
      sk.style(el, { display: "none" });
      sk.classes(el, { add: ["x"] });
      sk.revert();
      return { html: el.outerHTML, style: el.hasAttribute("style"), cls: el.hasAttribute("class") };
    });
    expect(out).toEqual({ html: '<p id="bare">No attributes</p>', style: false, cls: false });
  });

  test("two variations do not revert each other", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const a = swapkit.create({ id: "a" });
      const b = swapkit.create({ id: "b" });
      a.insert(document.querySelector(".price")!, "afterend", "<i>from a</i>");
      b.insert(document.querySelector(".price")!, "afterend", "<i>from b</i>");
      a.revert();
    });
    await expect(page.locator('[data-swap="a"]')).toHaveCount(0);
    await expect(page.locator('[data-swap="b"]')).toHaveCount(1);
  });
});

test.describe("waitFor and re-rendering pages", () => {
  test("finds an element the theme renders late", async ({ page }) => {
    await open(page, "product.html", "?late=400");
    const text = await page.evaluate(async () => (await swapkit.waitFor(".late-target", { timeout: 3000 })).textContent);
    expect(text).toBe("Rendered late");
  });

  test("times out with a readable message", async ({ page }) => {
    await open(page);
    const msg = await page.evaluate(() => swapkit.waitFor(".nope", { timeout: 200 }).then(() => "resolved", (e: Error) => e.message));
    expect(msg).toContain('timed out after 200ms waiting for ".nope"');
  });

  test("waits for visibility using real layout", async ({ page }) => {
    await open(page);
    const result = page.evaluate(async () => {
      const el = document.querySelector(".plain") as HTMLElement;
      el.style.display = "none";
      setTimeout(() => (el.style.display = ""), 300);
      const t0 = performance.now();
      await swapkit.waitFor(".plain", { visible: true, timeout: 3000 });
      return performance.now() - t0;
    });
    expect(await result).toBeGreaterThan(250);
  });

  test("a snippet that loads twice injects once", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const run = () => {
        const sk = swapkit.create({ id: "twice" });
        sk.once("build", () => sk.insert(document.querySelector(".price")!, "afterend", "<b id='badge'>Badge</b>"));
      };
      run();
      run();
    });
    await expect(page.locator("#badge")).toHaveCount(1);
  });

  test("when the theme replaces the target, the variation can re-apply and revert still cleans everything", async ({ page }) => {
    await open(page, "product.html", "?rerender=150");
    await page.evaluate(async () => {
      const sk = swapkit.create({ id: "rerender" });
      // Re-apply whenever the target node is replaced, the way a variation on a re-rendering section has to.
      let current: Element | null = null;
      const apply = () => {
        const el = document.getElementById("target");
        if (!el || el === current) return;
        current = el;
        sk.text(el, "Variation text");
      };
      apply();
      const obs = new MutationObserver(apply);
      obs.observe(document.body, { childList: true, subtree: true });
      sk.onRevert(() => obs.disconnect());
      (window as any).__sk = sk;
    });
    await page.waitForFunction(() => (window as any).__rerenders >= 3);
    await expect(page.locator("#target")).toHaveText("Variation text");
    const before = await page.evaluate(() => {
      (window as any).__sk.revert();
      return document.getElementById("target")!.textContent;
    });
    // Reverting restores the text each applied node had; nothing keeps re-applying afterwards.
    expect(before).toMatch(/^(Re-rendered \d|Original target)$/);
    await page.waitForTimeout(300);
    await expect(page.locator("#target")).not.toHaveText("Variation text");
  });

  test("a pending waitFor does not inject after revert", async ({ page }) => {
    await open(page, "product.html", "?late=300");
    const outcome = await page.evaluate(async () => {
      const sk = swapkit.create({ id: "pending" });
      const p = sk.waitFor(".late-target", { timeout: 3000 }).then(
        (el: Element) => { sk.text(el, "too late"); return "injected"; },
        (e: Error) => e.name,
      );
      sk.revert();
      return p;
    });
    expect(outcome).toBe("SwapRevertedError");
    await page.waitForTimeout(500);
    await expect(page.locator(".late-target")).toHaveText("Rendered late");
  });
});

test.describe("bucket", () => {
  test("is sticky across reloads", async ({ page }) => {
    await open(page);
    const first = await page.evaluate(() => swapkit.bucket("sticky"));
    for (let i = 0; i < 3; i++) {
      await open(page);
      expect(await page.evaluate(() => swapkit.bucket("sticky"))).toBe(first);
    }
  });

  test("can be forced with ?swap=testId:B and the original with :A", async ({ page }) => {
    await open(page, "product.html", "?swap=t:B");
    expect(await page.evaluate(() => swapkit.bucket("t"))).toBe("B");
    await open(page, "product.html", "?swap=t:A");
    expect(await page.evaluate(() => swapkit.bucket("t"))).toBe("A");
  });

  test("stays sticky when localStorage is blocked, using the cookie", async ({ page }) => {
    await page.addInitScript(() => {
      const block = () => { throw new DOMException("blocked", "SecurityError"); };
      Storage.prototype.getItem = block;
      Storage.prototype.setItem = block;
    });
    await open(page);
    const first = await page.evaluate(() => swapkit.bucket("blocked"));
    for (let i = 0; i < 3; i++) {
      await open(page);
      expect(await page.evaluate(() => swapkit.bucket("blocked"))).toBe(first);
    }
  });

  test("assigns both groups across many visitors", async ({ browser }) => {
    const seen = new Set<string>();
    for (let i = 0; i < 20 && seen.size < 2; i++) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await serve(page);
      await open(page);
      seen.add(await page.evaluate(() => swapkit.bucket("spread")));
      await ctx.close();
    }
    expect([...seen].sort()).toEqual(["A", "B"]);
  });
});

test.describe("antiFlicker", () => {
  test("really hides the target, and the failsafe shows it again without done()", async ({ page }) => {
    await open(page);
    await page.evaluate(() => swapkit.antiFlicker(".price { opacity: 0 !important }", { timeout: 600 }));
    await expect(page.locator(".price")).toHaveCSS("opacity", "0");
    await expect(page.locator(".price")).toHaveCSS("opacity", "1", { timeout: 2000 });
    await expect(page.locator('style[data-swap="anti-flicker"]')).toHaveCount(0);
  });

  test("done() shows it straight away", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      (window as any).__af = swapkit.antiFlicker(".price { opacity: 0 !important }");
    });
    await expect(page.locator(".price")).toHaveCSS("opacity", "0");
    await page.evaluate(() => (window as any).__af.done());
    await expect(page.locator(".price")).toHaveCSS("opacity", "1");
  });
});

test.describe("track", () => {
  test("pushes to dataLayer and dispatches swap:track", async ({ page }) => {
    await open(page);
    const out = await page.evaluate(() => {
      const events: unknown[] = [];
      window.addEventListener("swap:track", (e) => events.push((e as CustomEvent).detail));
      swapkit.create({ id: "tr" }).track("exposure", { test: "t", variant: "B" });
      return { layer: (window as any).dataLayer, events };
    });
    const expected = { event: "swap_exposure", test: "t", variant: "B" };
    expect(out.layer).toEqual([expected]);
    expect(out.events).toEqual([expected]);
  });
});

test.describe("shopify", () => {
  test("cart helpers talk to the Ajax endpoints with the shop's cookie and no tokens", async ({ page, context }) => {
    await context.addCookies([{ name: "cart", value: "abc123", url: ORIGIN }]);
    const seen: { url: string; cookie: string; auth: string | undefined }[] = [];
    let count = 0;
    await page.route(`${ORIGIN}/cart**`, (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      seen.push({ url: path, cookie: req.headers()["cookie"] ?? "", auth: req.headers()["authorization"] });
      if (path === "/cart/add.js") count += 1;
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ token: "tok", item_count: count, total_price: 2500 * count, currency: "USD", items: [] }),
      });
    });
    await open(page);
    const result = await page.evaluate(async () => {
      const added = await swapkit.shopify.cart.add({ id: 1 });
      const changed = await swapkit.shopify.cart.change(1, 3);
      return { added: added.item_count, changed: changed.total_price };
    });
    expect(result.added).toBe(1);
    expect(seen.map((s) => s.url)).toEqual(["/cart/add.js", "/cart.js", "/cart/change.js"]);
    expect(seen.every((s) => s.cookie.includes("cart=abc123"))).toBe(true);
    expect(seen.every((s) => s.auth === undefined)).toBe(true);
  });

  test("a failed add throws Shopify's message", async ({ page }) => {
    // Chrome logs the 422 itself as a console error; that is expected here.
    errors = [];
    page.removeAllListeners("console");
    await page.route(`${ORIGIN}/cart/add.js`, (route) =>
      route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ status: 422, message: "Cart Error", description: "All 1 sold out" }) }));
    await open(page);
    const msg = await page.evaluate(() => swapkit.shopify.cart.add({ id: 1 }).then(() => "ok", (e: Error) => e.message));
    expect(msg).toContain("All 1 sold out");
  });

  test("onCartChange fires for a change made through swapkit", async ({ page }) => {
    await page.route(`${ORIGIN}/cart/update.js`, (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ token: "t", item_count: 5, total_price: 1, currency: "USD", items: [] }) }));
    await open(page);
    const count = await page.evaluate(async () => {
      let got = 0;
      swapkit.shopify.onCartChange((c: any) => (got = c.item_count));
      await swapkit.shopify.cart.update({ "1": 5 });
      return got;
    });
    expect(count).toBe(5);
  });

  test("product.current reads the page's JSON and currency.format works in Chrome", async ({ page }) => {
    await open(page);
    const out = await page.evaluate(() => ({
      product: swapkit.shopify.product.current(),
      usd: swapkit.shopify.currency.format(2500, { currency: "USD", locale: "en-US" }),
      jpy: swapkit.shopify.currency.format(150000, { currency: "JPY", locale: "en-US" }),
      eur: swapkit.shopify.currency.format(1999, { currency: "EUR", locale: "fr-FR" }),
    }));
    expect(out.product).toMatchObject({ id: 42, handle: "everyday-tee" });
    expect(out.product.variants).toHaveLength(2);
    expect(out.usd).toBe("$25.00");
    expect(out.jpy).toBe("¥1,500");
    expect(out.eur.replace(/\s/g, " ")).toBe("19,99 €");
  });
});

test.describe("waitForGlobal", () => {
  test("resolves when a script defines the global later", async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      setTimeout(() => { (window as any).lateLib = { fn: {} }; setTimeout(() => { (window as any).lateLib.fn.plugin = () => "ok"; }, 200); }, 200);
      const plugin = await swapkit.waitForGlobal("lateLib.fn.plugin", { timeout: 3000 });
      return plugin();
    });
    expect(result).toBe("ok");
  });

  test("times out with a readable message", async ({ page }) => {
    await open(page);
    const msg = await page.evaluate(() => swapkit.waitForGlobal("neverDefined", { timeout: 200 }).then(() => "resolved", (e: Error) => e.message));
    expect(msg).toContain('timed out after 200ms waiting for global "neverDefined"');
  });

  test("a pending wait stops on revert and the global arriving later does nothing", async ({ page }) => {
    await open(page);
    const out = await page.evaluate(async () => {
      const sk = swapkit.create({ id: "wg" });
      let ran = false;
      const p = sk.waitForGlobal("lateTool").then(() => { ran = true; return "resolved"; }, (e: Error) => e.name);
      sk.revert();
      const outcome = await p;
      (window as any).lateTool = {};
      await new Promise((r) => setTimeout(r, 200));
      return { outcome, ran };
    });
    expect(out).toEqual({ outcome: "SwapRevertedError", ran: false });
  });
});

test.describe("onMedia and log", () => {
  test("onMedia follows real viewport changes and stops on revert", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await open(page);
    await page.evaluate(() => {
      const sk = swapkit.create({ id: "mm" });
      (window as any).__seen = [];
      sk.onMedia("(max-width: 749px)", (m: boolean) => (window as any).__seen.push(m));
    });
    await page.setViewportSize({ width: 500, height: 700 });
    await page.waitForFunction(() => (window as any).__seen.length === 2);
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.waitForFunction(() => (window as any).__seen.length === 3);
    await page.evaluate(() => swapkit.create({ id: "mm" }).revert());
    await page.setViewportSize({ width: 400, height: 700 });
    await page.waitForTimeout(250);
    expect(await page.evaluate(() => (window as any).__seen)).toEqual([false, true, false]);
  });

  test("log is silent normally and prints with ?swap_debug=1", async ({ page }) => {
    const logs: string[] = [];
    page.on("console", (m) => m.type() === "log" && logs.push(m.text()));
    await open(page);
    await page.evaluate(() => swapkit.create({ id: "quiet" }).log("nothing"));
    expect(logs.filter((l) => l.includes("swapkit:"))).toEqual([]);
    await open(page, "product.html", "?swap_debug=1");
    await page.evaluate(() => swapkit.create({ id: "loud" }).log("hello"));
    expect(logs).toContain("[swapkit:loud] hello");
  });
});

test.describe("script", () => {
  test("loads and runs a script, then removes the tag on revert", async ({ page }) => {
    await open(page);
    const out = await page.evaluate(async () => {
      const sk = swapkit.create({ id: "sc" });
      const el = await sk.script("/lib.js");
      const during = { ran: (window as any).__lib, tag: el.getAttribute("data-swap"), count: document.querySelectorAll("script[data-swap]").length };
      sk.revert();
      return { during, after: document.querySelectorAll("script[data-swap]").length, stillRan: (window as any).__lib };
    });
    expect(out).toEqual({ during: { ran: 1, tag: "sc", count: 1 }, after: 0, stillRan: 1 });
  });

  test("asking twice runs the script once", async ({ page }) => {
    await open(page);
    const ran = await page.evaluate(async () => {
      const sk = swapkit.create({ id: "sc2" });
      await Promise.all([sk.script("/lib.js"), sk.script("/lib.js")]);
      return (window as any).__lib;
    });
    expect(ran).toBe(1);
  });

  test("a missing script rejects with a readable message and leaves no tag", async ({ page }) => {
    errors.length = 0; // Chrome logs the failed request itself as a console error; that is expected here.
    await open(page);
    const out = await page.evaluate(async () => {
      const sk = swapkit.create({ id: "sc3" });
      const msg = await sk.script("/nope.js").then(() => "loaded", (e: Error) => e.message);
      return { msg, tags: document.querySelectorAll("script[data-swap]").length };
    });
    expect(out.msg).toContain("could not load script /nope.js");
    expect(out.tags).toBe(0);
    errors.length = 0;
  });
});

test.describe("js", () => {
  test("wires inserted buttons and reverts with the HTML", async ({ page }) => {
    await open(page);
    const out = await page.evaluate(() => {
      const sk = swapkit.create({ id: "jsr" });
      sk.insert(document.body, "beforeend", '<div id="box"><button id="b">Add</button><span id="n">0</span></div>');
      sk.js('var clicks = 0; document.getElementById("b").addEventListener("click", function () { document.getElementById("n").textContent = String(++clicks); });');
      (window as any).__sk = sk;
      return document.querySelectorAll("script[data-swap]").length;
    });
    expect(out).toBe(1);
    await page.click("#b");
    await page.click("#b");
    await expect(page.locator("#n")).toHaveText("2");
    const after = await page.evaluate(() => {
      (window as any).__sk.revert();
      return { box: !!document.getElementById("box"), tags: document.querySelectorAll("script[data-swap]").length, leaked: "clicks" in window };
    });
    expect(after).toEqual({ box: false, tags: 0, leaked: false });
  });

  test("a throwing script reaches the caller as an error", async ({ page }) => {
    await open(page);
    const msg = await page.evaluate(() => {
      const sk = swapkit.create({ id: "jse" });
      try { sk.js("throw new Error('inline boom');"); return "no error"; } catch (e) { return (e as Error).message; } finally { sk.revert(); }
    });
    expect(msg).toBe("inline boom");
  });

  test("a page policy that blocks inline scripts is reported", async ({ page }) => {
    await page.route("https://fixture.test/csp.html", (route) =>
      route.fulfill({ contentType: "text/html", headers: { "content-security-policy": "script-src https://fixture.test" }, body: "<!doctype html><body><p>csp page</p></body>" }));
    await page.goto("https://fixture.test/csp.html");
    await page.addScriptTag({ url: "https://fixture.test/swapkit.iife.js" });
    errors.length = 0; // Chrome logs the policy violation itself; that is expected here.
    const msg = await page.evaluate(() => {
      const sk = swapkit.create({ id: "jsc" });
      try { sk.js("window.__ran = true;"); return "ran"; } catch (e) { return (e as Error).message; } finally { sk.revert(); }
    });
    expect(msg).toContain("did not run");
    expect(await page.evaluate(() => (window as any).__ran)).toBeUndefined();
    errors.length = 0;
  });
});
