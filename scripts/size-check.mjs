import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const LIMIT = 5 * 1024; // 5 KB gzipped
const file = "dist/swapkit.iife.js";
const size = gzipSync(readFileSync(file), { level: 9 }).length;
const kb = (n) => (n / 1024).toFixed(2) + " KB";

if (size > LIMIT) {
  console.error(`size-check: ${file} is ${kb(size)} gzipped, over the ${kb(LIMIT)} limit`);
  process.exit(1);
}
console.log(`size-check: ${file} is ${kb(size)} gzipped (limit ${kb(LIMIT)})`);
