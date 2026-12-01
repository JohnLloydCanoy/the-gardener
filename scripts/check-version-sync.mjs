import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(rootDir, "package.json"), "utf8"));
const plugin = JSON.parse(readFileSync(resolve(rootDir, "plugin.json"), "utf8"));

if (typeof pkg.version !== "string" || typeof plugin.version !== "string" || !pkg.version) {
  console.error("Error: Missing valid string version in package.json or plugin.json");
  process.exit(1);
}

if (pkg.version !== plugin.version) {
  console.error(
    `Version mismatch: package.json (${pkg.version}) !== plugin.json (${plugin.version})`,
  );
  process.exit(1);
}

console.log(`Version sync OK: ${pkg.version}`);
