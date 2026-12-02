import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderGardenerBanner } from "../../src/report/banner.js";

const ROOT = resolve(import.meta.dirname, "../..");
const RENDER_SCRIPT = resolve(ROOT, "assets/terminal/render-banner.mjs");
const BUNDLE = resolve(ROOT, "dist/gardener.mjs");

describe("neofetch terminal banner", () => {
  it("renders colored Neofetch ASCII art without box borders or half-blocks", () => {
    const out = execFileSync(process.execPath, [RENDER_SCRIPT], { encoding: "utf8" });
    expect(out).toContain("\x1b[38;2;");
    expect(out).not.toContain("▀");
    expect(out).not.toContain("╭");
    expect(out).toContain("the-gardener");
    expect(out).toContain("antigravity");
    expect(out).toContain("1.0.0");
    expect(out).toContain("███");
  });

  it("exposes `gardener banner` in dist/gardener.mjs with --plain and NO_COLOR support", () => {
    const colored = execFileSync(process.execPath, [BUNDLE, "banner"], { encoding: "utf8" });
    expect(colored).toContain("\x1b[38;2;");
    expect(colored).toContain("the-gardener");

    const plainFlag = execFileSync(process.execPath, [BUNDLE, "banner", "--plain"], { encoding: "utf8" });
    expect(plainFlag).not.toContain("\x1b[");
    expect(plainFlag).toContain("the-gardener@antigravity");
    expect(plainFlag).toContain("Version: 1.0.0");

    const noColor = execFileSync(process.execPath, [BUNDLE, "banner"], {
      encoding: "utf8",
      env: { ...process.env, NO_COLOR: "1" },
    });
    expect(noColor).toBe(plainFlag);
  });

  it("removes legacy setup.mjs and substitutes version dynamically", () => {
    expect(existsSync(resolve(ROOT, "assets/terminal/setup.mjs"))).toBe(false);
    const custom = renderGardenerBanner("2.3.4", false);
    expect(custom).toContain("Version: 2.3.4");
    expect(custom).not.toContain("Version: 1.0.0");
  });
});
