import { build } from "esbuild";
import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

// Start clean, so old output never ends up in the published package.
rmSync("dist", { recursive: true, force: true });

const common = { entryPoints: ["src/index.ts"], bundle: true, target: "es2020", minify: true, legalComments: "none" };

await build({ ...common, format: "esm", outfile: "dist/swapkit.js" });
await build({ ...common, format: "iife", globalName: "swapkit", outfile: "dist/swapkit.iife.js" });
execSync("tsc --emitDeclarationOnly --declaration --outDir dist/types -p tsconfig.build.json", { stdio: "inherit" });
console.log("built dist/swapkit.js and dist/swapkit.iife.js");

execSync("node scripts/size-check.mjs", { stdio: "inherit" });
