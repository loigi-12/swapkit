// Takes before/after screenshots of the three Dawn examples on a product page.
// Usage: node scripts/screenshots.mjs [productUrl]
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "https://xiilegions.com/products/st-michael-hoodie";
const lib = readFileSync("dist/swapkit.iife.js", "utf8");
const examples = [
  { name: "free-shipping-bar", dir: "dawn-free-shipping-bar", scroll: 0 },
  { name: "trust-badges", dir: "dawn-trust-badges", scroll: 0 },
  { name: "sticky-atc", dir: "dawn-sticky-atc", scroll: 900 },
];

const browser = await chromium.launch({ channel: "chrome" });
for (const ex of examples) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: "load" });
  await page.waitForSelector("button[name='add']");
  // Hide a third-party review popup that floats over the bottom-left of the page, so it cannot cover the example.
  await page.addStyleTag({ content: "[class*='loox-pn'], .loox-pn{display:none !important}" });
  await page.waitForTimeout(2500); // let third-party widgets settle
  await page.evaluate((y) => window.scrollTo(0, y), ex.scroll);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1500); // lazy images
  await page.screenshot({ path: `docs/img/${ex.name}-before.png` });

  await page.addScriptTag({ content: lib });
  await page.addScriptTag({ content: readFileSync(`examples/${ex.dir}/variation.js`, "utf8") });
  await page.waitForTimeout(1500);
  await page.evaluate((y) => window.scrollTo(0, y), ex.scroll);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `docs/img/${ex.name}-after.png` });

  // Revert and confirm the page is clean.
  const left = await page.evaluate((id) => {
    window.swapkit.create({ id }).revert();
    return document.querySelectorAll("[data-swap]").length;
  }, ex.name);
  console.log(`${ex.name}: reverted, ${left} data-swap nodes left`);
  await page.close();
}
await browser.close();
