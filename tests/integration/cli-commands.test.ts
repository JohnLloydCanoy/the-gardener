import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const bundlePath = resolve(rootDir, "dist/gardener.mjs");
const fixturesDir = resolve(rootDir, "tests/fixtures");
const pkgVersion = (JSON.parse(readFileSync(resolve(rootDir, "package.json"), "utf8")) as { version: string }).version;
const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function createRepo(): string {
  const dir = createTempDir("gardener-cli-repo-");
  git(dir, "init");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test User");
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "base.ts"), "export const ready = true;\n", "utf8");
  git(dir, "add", ".");
  git(dir, "commit", "-m", "initial");
  return dir;
}

function copyFixture(repoDir: string, fixtureName: string, destRelPath: string): void {
  const dest = join(repoDir, destRelPath);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, readFileSync(join(fixturesDir, fixtureName), "utf8"), "utf8");
}

function runCli(args: string[], cwd: string = rootDir): { status: number | null; stdout: string; stderr: string } {
  const res = spawnSync(process.execPath, [bundlePath, ...args], {
    encoding: "utf8",
    cwd,
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("dist/gardener.mjs CLI commands", () => {
  it("reports clean check in text and json formats and exits 0 with --ci", () => {
    const repo = createRepo();
    copyFixture(repo, "clean.ts", "src/clean.ts");

    const textRes = runCli(["check", "--cwd", repo, "--format", "text", "--ci"]);
    expect(textRes.status).toBe(0);
    expect(textRes.stdout).toContain("No issues found.");

    const jsonRes = runCli(["check", `--cwd=${repo}`, "--format=json", "--ci"]);
    expect(jsonRes.status).toBe(0);
    const parsed = JSON.parse(jsonRes.stdout) as {
      findings: unknown[];
      summary: { errors: number; warnings: number; changedFiles: number };
    };
    expect(parsed.findings).toHaveLength(0);
    expect(parsed.summary.errors).toBe(0);
    expect(parsed.summary.warnings).toBe(0);
    expect(parsed.summary.changedFiles).toBe(1);
  });

  it("scans multi-language fixtures, respects inline suppression, and honors --ci exit codes", () => {
    const repo = createRepo();
    copyFixture(repo, "buggy.ts", "src/buggy.ts");
    copyFixture(repo, "buggy.py", "src/buggy.py");
    copyFixture(repo, "buggy.go", "src/buggy.go");

    const noCi = runCli(["check", "--cwd", repo, "--format", "json"]);
    expect(noCi.status).toBe(0);

    const parsed = JSON.parse(noCi.stdout) as {
      findings: Array<{ filePath: string; ruleId: string; severity: string }>;
      summary: { errors: number; warnings: number };
    };

    const tsRules = parsed.findings.filter((f) => f.filePath === "src/buggy.ts").map((f) => f.ruleId);
    expect(tsRules).toEqual([
      "anti-cheating/safety-suppression",
      "anti-cheating/unsafe-type-cast",
      "diff-bloat/stray-debugger",
      "silent-errors/empty-catch",
    ]);

    const pyRules = parsed.findings.filter((f) => f.filePath === "src/buggy.py").map((f) => f.ruleId);
    expect(pyRules).toEqual([
      "anti-cheating/safety-suppression",
      "diff-bloat/stray-debugger",
      "diff-bloat/stray-debug-log",
      "silent-errors/empty-catch",
    ]);

    const goRules = parsed.findings.filter((f) => f.filePath === "src/buggy.go").map((f) => f.ruleId);
    expect(goRules).toEqual(["anti-cheating/unimplemented-stub"]);

    const withCi = runCli(["check", "--cwd", repo, "--format", "text", "--ci"]);
    expect(withCi.status).toBe(1);
    expect(withCi.stdout).toContain("src/buggy.ts");
    expect(withCi.stdout).toContain("Summary:");
  });

  it("honors blockOn config with --ci on warn-only diffs", () => {
    const repo = createRepo();
    writeFileSync(join(repo, "src", "warn.ts"), "export const val = (1 as any);\n", "utf8");

    const defaultCi = runCli(["check", "--cwd", repo, "--ci"]);
    expect(defaultCi.status).toBe(0);

    writeFileSync(join(repo, ".gardener.json"), JSON.stringify({ blockOn: "warn" }), "utf8");
    const strictCi = runCli(["check", "--cwd", repo, "--ci"]);
    expect(strictCi.status).toBe(1);
  });

  it("applies .gardener.json rules, ignore globs, file suppressions, and corrupt-config fail-open", () => {
    const repo = createRepo();
    mkdirSync(join(repo, "src", "generated"), { recursive: true });
    writeFileSync(join(repo, "src", "generated", "gen.ts"), "debugger;\n", "utf8");
    writeFileSync(join(repo, "src", "ignored-file.ts"), "// gardener-ignore-file\ndebugger;\n", "utf8");
    writeFileSync(join(repo, "src", "catch.ts"), "try { work(); } catch (e) {}\n", "utf8");
    writeFileSync(
      join(repo, ".gardener.json"),
      JSON.stringify({
        enabled: false,
        ignore: ["src/generated/**"],
        rules: { "silent-errors/empty-catch": "off" },
      }),
      "utf8",
    );

    const configured = runCli(["check", "--cwd", repo, "--format", "json", "--ci"]);
    expect(configured.status).toBe(0);
    const parsed = JSON.parse(configured.stdout) as { findings: unknown[] };
    expect(parsed.findings).toHaveLength(0);

    // Corrupt .gardener.json fails open to defaults with a stderr warning and still catches errors.
    writeFileSync(join(repo, ".gardener.json"), "{ bad json", "utf8");
    const corrupt = runCli(["check", "--cwd", repo, "--ci"]);
    expect(corrupt.status).toBe(1);
    expect(corrupt.stderr).toContain("Invalid .gardener.json");
  });

  it("fails open with exit 0 and clear skip message on non-git directories", () => {
    const nonGit = createTempDir("gardener-cli-nongit-");

    const textRes = runCli(["check", "--cwd", nonGit, "--format", "text", "--ci"]);
    expect(textRes.status).toBe(0);
    expect(textRes.stdout).toContain("Check Skipped");
    expect(textRes.stdout).toContain("not a git repository");

    const jsonRes = runCli(["check", "--cwd", nonGit, "--format", "json", "--ci"]);
    expect(jsonRes.status).toBe(0);
    const parsed = JSON.parse(jsonRes.stdout) as { summary: { skipReason?: string } };
    expect(parsed.summary.skipReason).toBe("not-a-git-repo");
  });

  it("supports --help, -h, check --help, --version, and -v with exit 0", () => {
    for (const args of [["--help"], ["-h"], ["check", "--help"]]) {
      const res = runCli(args);
      expect(res.status, args.join(" ")).toBe(0);
      expect(res.stdout).toContain("Usage:");
    }

    for (const args of [["--version"], ["-v"]]) {
      const res = runCli(args);
      expect(res.status, args.join(" ")).toBe(0);
      expect(res.stdout.trim()).toBe(pkgVersion);
    }
  });

  it("returns exit code 2 with stderr message on usage errors", () => {
    const missingDir = join(tmpdir(), `gardener-does-not-exist-${Date.now()}`);
    const badInvocations: string[][] = [
      [],
      ["unknown-cmd"],
      ["check", "--unknown-flag"],
      ["check", "--format", "xml"],
      ["check", "--format=xml"],
      ["check", "--cwd"],
      ["check", "--cwd", "--ci"],
      ["check", "extra-positional"],
      ["check", "--cwd", missingDir],
    ];

    for (const args of badInvocations) {
      const res = runCli(args);
      expect(res.status, args.join(" ")).toBe(2);
      expect(res.stderr.trim().length, args.join(" ")).toBeGreaterThan(0);
    }
  });
});
