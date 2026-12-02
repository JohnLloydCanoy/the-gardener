import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const RENDER_SCRIPT = resolve(ROOT, "assets/terminal/render-banner.mjs");
const SETUP_SCRIPT = resolve(ROOT, "assets/terminal/setup.mjs");

describe("terminal banner & installer", () => {
  it("renders the 24-bit TrueColor ANSI banner with version and quote", () => {
    const out = execFileSync(process.execPath, [RENDER_SCRIPT], { encoding: "utf8" });
    expect(out).toContain("\x1b[38;2;");
    expect(out).toContain("THE ");
    expect(out).toContain("GARDENER");
    expect(out).toContain("version 1.0.0");
    expect(out).not.toContain("Ready (Stop hook");
  });

  it("renders a clean monochrome Unicode banner without ANSI escapes", () => {
    const out = execFileSync(process.execPath, [RENDER_SCRIPT, "--unicode"], { encoding: "utf8" });
    expect(out).not.toContain("\x1b[");
    expect(out).toContain("THE GARDENER");
    expect(out).toContain("version 1.0.0");
    expect(out).toContain("Cut the AI bloat. Keep your code");
  });

  it("runs setup.mjs --preview cleanly in non-TTY mode", () => {
    const out = execFileSync(process.execPath, [SETUP_SCRIPT, "--preview"], {
      encoding: "utf8",
      env: { ...process.env, NO_COLOR: "1" },
    });
    expect(out).toContain("THE GARDENER");
    expect(out).toContain("Downloading the-gardener");
    expect(out).toContain("Verifying manifest & hooks");
  });
});
