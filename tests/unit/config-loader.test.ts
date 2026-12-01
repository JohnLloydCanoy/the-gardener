import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cloneDefaultEngineOptions, loadConfig } from "../../src/config/loader.js";
import { DEFAULT_ENGINE_OPTIONS } from "../../src/types.js";

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("loadConfig", () => {
  it("returns exact cloned defaults silently when .gardener.json is missing", () => {
    const dir = createTempDir("gardener-cfg-empty-");
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    const cfg = loadConfig(dir);
    expect(cfg).toEqual(DEFAULT_ENGINE_OPTIONS);
    expect(cfg).not.toBe(DEFAULT_ENGINE_OPTIONS);
    expect(cfg.limits).not.toBe(DEFAULT_ENGINE_OPTIONS.limits);
    expect(cfg.rules).not.toBe(DEFAULT_ENGINE_OPTIONS.rules);
    expect(cfg.ignore).not.toBe(DEFAULT_ENGINE_OPTIONS.ignore);
    expect(stderrSpy).not.toHaveBeenCalled();

    cfg.ignore.push("mutated/**");
    cfg.rules["silent-errors/empty-catch"] = "off";
    expect(cloneDefaultEngineOptions()).toEqual(DEFAULT_ENGINE_OPTIONS);
  });

  it("applies partial overrides over defaults cleanly", () => {
    const dir = createTempDir("gardener-cfg-override-");
    writeFileSync(
      join(dir, ".gardener.json"),
      JSON.stringify({
        enabled: false,
        blockOn: "warn",
        maxStopRetries: 2,
        allowCommentedCatch: true,
        ignore: ["src/generated/**", "vendor/custom/**"],
        limits: {
          maxChangedFiles: 100,
          maxCommentRatio: 0.75,
        },
        rules: {
          "silent-errors/empty-catch": "off",
          "diff-bloat/stray-debug-log": "error",
        },
      }),
      "utf8",
    );

    const cfg = loadConfig(dir);
    expect(cfg.enabled).toBe(false);
    expect(cfg.blockOn).toBe("warn");
    expect(cfg.maxStopRetries).toBe(2);
    expect(cfg.allowCommentedCatch).toBe(true);
    expect(cfg.ignore).toEqual(["src/generated/**", "vendor/custom/**"]);
    expect(cfg.limits).toEqual({
      ...DEFAULT_ENGINE_OPTIONS.limits,
      maxChangedFiles: 100,
      maxCommentRatio: 0.75,
    });
    expect(cfg.rules["silent-errors/empty-catch"]).toBe("off");
    expect(cfg.rules["diff-bloat/stray-debug-log"]).toBe("error");
    expect(cfg.rules["diff-bloat/stray-debugger"]).toBe("error");
  });

  it("discovers repoRoot/.gardener.json from a subdirectory and prefers cwd config when present", () => {
    const repoRoot = createTempDir("gardener-cfg-root-");
    const subDir = join(repoRoot, "packages", "api");
    mkdirSync(subDir, { recursive: true });

    writeFileSync(
      join(repoRoot, ".gardener.json"),
      JSON.stringify({ blockOn: "warn", maxStopRetries: 3 }),
      "utf8",
    );

    const fromRoot = loadConfig(subDir, repoRoot);
    expect(fromRoot.blockOn).toBe("warn");
    expect(fromRoot.maxStopRetries).toBe(3);

    writeFileSync(
      join(subDir, ".gardener.json"),
      JSON.stringify({ blockOn: "error", maxStopRetries: 0 }),
      "utf8",
    );

    const fromSub = loadConfig(subDir, repoRoot);
    expect(fromSub.blockOn).toBe("error");
    expect(fromSub.maxStopRetries).toBe(0);
  });

  it("passes through unknown root keys, unknown limits keys, and unknown future rule IDs", () => {
    const dir = createTempDir("gardener-cfg-forward-");
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    writeFileSync(
      join(dir, ".gardener.json"),
      JSON.stringify({
        $schema: "https://example.com/gardener.schema.json",
        futureFlag: true,
        blockOn: "warn",
        limits: {
          deadlineMs: 5000,
          futureLimit: 99,
        },
        rules: {
          "silent-errors/swallowed-error": "off",
          "future-v2/dead-import": "warn",
        },
      }),
      "utf8",
    );

    const cfg = loadConfig(dir);
    expect(stderrSpy).not.toHaveBeenCalled();
    expect(cfg.blockOn).toBe("warn");
    expect(cfg.limits.deadlineMs).toBe(5000);
    expect(cfg.rules["silent-errors/swallowed-error"]).toBe("off");
    expect(Object.prototype.hasOwnProperty.call(cfg.rules, "future-v2/dead-import")).toBe(false);
  });

  it("parses valid UTF-8 BOM prefixed .gardener.json cleanly", () => {
    const dir = createTempDir("gardener-cfg-bom-");
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    writeFileSync(join(dir, ".gardener.json"), `\uFEFF${JSON.stringify({ blockOn: "warn" })}`, "utf8");

    const cfg = loadConfig(dir);
    expect(cfg.blockOn).toBe("warn");
    expect(stderrSpy).not.toHaveBeenCalled();
  });

  it("fails open with one stderr warning on corrupt JSON, non-objects, invalid fields, and directories", () => {
    const cases: Array<{ name: string; setup: (dir: string) => void }> = [
      {
        name: "corrupt JSON",
        setup: (dir) => writeFileSync(join(dir, ".gardener.json"), "{ invalid json", "utf8"),
      },
      {
        name: "array root",
        setup: (dir) => writeFileSync(join(dir, ".gardener.json"), "[]", "utf8"),
      },
      {
        name: "null root",
        setup: (dir) => writeFileSync(join(dir, ".gardener.json"), "null", "utf8"),
      },
      {
        name: "invalid known-rule severity",
        setup: (dir) =>
          writeFileSync(
            join(dir, ".gardener.json"),
            JSON.stringify({ rules: { "silent-errors/empty-catch": "critical" } }),
            "utf8",
          ),
      },
      {
        name: "out-of-range maxCommentRatio",
        setup: (dir) =>
          writeFileSync(
            join(dir, ".gardener.json"),
            JSON.stringify({ limits: { maxCommentRatio: 1.5 } }),
            "utf8",
          ),
      },
      {
        name: "directory named .gardener.json",
        setup: (dir) => mkdirSync(join(dir, ".gardener.json")),
      },
    ];

    for (const tc of cases) {
      const dir = createTempDir("gardener-cfg-bad-");
      tc.setup(dir);
      const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

      const cfg = loadConfig(dir);
      expect(cfg, tc.name).toEqual(DEFAULT_ENGINE_OPTIONS);
      expect(stderrSpy, tc.name).toHaveBeenCalledTimes(1);
      expect(String(stderrSpy.mock.calls[0]?.[0]), tc.name).toContain("Invalid .gardener.json");
      stderrSpy.mockRestore();
    }
  });
});
