import { readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const entryPoint = resolve(rootDir, "src/cli.ts");
const outfile = resolve(rootDir, "dist/gardener.mjs");
const pkg = JSON.parse(readFileSync(resolve(rootDir, "package.json"), "utf8"));

await build({
  entryPoints: [entryPoint],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  minify: true,
  legalComments: "none",
  define: {
    __GARDENER_VERSION__: JSON.stringify(pkg.version),
  },
});

const { size } = statSync(outfile);
console.log(`Built dist/gardener.mjs (${size} bytes)`);
