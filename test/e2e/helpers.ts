import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";

export const ORIGIN = "https://fixture.test";
const here = fileURLToPath(new URL(".", import.meta.url));
const fixtures = join(here, "fixtures");
const iife = join(here, "../../dist/swapkit.iife.js");

/** Serve the fixture pages and the built library from a fake https origin, so storage and cookies behave as on a real site. */
export async function serve(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.route(`${ORIGIN}/**`, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/swapkit.iife.js") {
      return route.fulfill({ contentType: "text/javascript", body: readFileSync(iife, "utf8") });
    }
    if (url.pathname === "/lib.js") {
      return route.fulfill({ contentType: "text/javascript", body: "window.__lib = (window.__lib || 0) + 1;" });
    }
    if (url.pathname.endsWith(".html")) {
      return route.fulfill({ contentType: "text/html", body: readFileSync(join(fixtures, url.pathname), "utf8") });
    }
    return route.fulfill({ status: 404, body: "not found" });
  });
  return errors;
}

/** Open a fixture with swapkit loaded. */
export async function open(page: Page, file = "product.html", query = ""): Promise<void> {
  await page.goto(`${ORIGIN}/${file}${query}`);
  await page.addScriptTag({ url: `${ORIGIN}/swapkit.iife.js` });
}
