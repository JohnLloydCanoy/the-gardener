import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { collectGitDiff } from "../../src/git/diff.js";
import {
  isCliOrScriptFile,
  isDocOrMarkdownFile,
  isIgnoredPath,
  isTestFile,
  normalizePosixPath,
  readSafeTextFile,
} from "../../src/git/filter.js";
import { mergeLineRanges, parseUnifiedDiff } from "../../src/git/parser.js";
import { DEFAULT_ENGINE_OPTIONS } from "../../src/types.js";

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

function initRepo(dir: string): void {
  git(dir, "init");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test User");
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("parseUnifiedDiff & mergeLineRanges", () => {
  it("parses single-line, multi-line, and multiple hunks while skipping pure deletions", () => {
    const raw = [
      "diff --git a/src/auth.ts b/src/auth.ts",
      "index 1111111..2222222 100644",
      "--- a/src/auth.ts",
      "+++ b/src/auth.ts",
      "@@ -3,0 +4 @@",
      "+const x = 1;",
      "@@ -10,3 +11,0 @@",
      "-removed1",
      "-removed2",
      "-removed3",
      "@@ -20,2 +18,4 @@",
      "+a",
      "+b",
      "+c",
      "+d",
    ].join("\r\n");

    const entries = parseUnifiedDiff(raw);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      filePath: "src/auth.ts",
      status: "modified",
      changedRanges: [
        { start: 4, end: 4 },
        { start: 18, end: 21 },
      ],
      addedLineCount: 5,
    });
  });

  it("handles renamed files with spaces and skips deleted or binary files", () => {
    const raw = [
      "diff --git a/old name.ts b/src/new name.ts",
      "similarity index 90%",
      "rename from old name.ts",
      "rename to src/new name.ts",
      "--- a/old name.ts",
      "+++ b/src/new name.ts\t",
      "@@ -1 +1,2 @@",
      "+line1",
      "+line2",
      "diff --git a/gone.ts b/gone.ts",
      "deleted file mode 100644",
      "--- a/gone.ts",
      "+++ /dev/null",
      "@@ -1,2 +0,0 @@",
      "-old",
      "diff --git a/logo.png b/logo.png",
      "Binary files a/logo.png and b/logo.png differ",
    ].join("\n");

    const entries = parseUnifiedDiff(raw);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      filePath: "src/new name.ts",
      status: "renamed",
      changedRanges: [{ start: 1, end: 2 }],
    });
  });

  it("merges overlapping and adjacent ranges cleanly", () => {
    expect(
      mergeLineRanges([
        { start: 10, end: 12 },
        { start: 1, end: 3 },
        { start: 4, end: 6 },
        { start: 11, end: 15 },
      ]),
    ).toEqual([
      { start: 1, end: 6 },
      { start: 10, end: 15 },
    ]);
  });
});

describe("filter utilities", () => {
  it("normalizes Windows backslashes and matches default + extra ignore globs", () => {
    expect(normalizePosixPath(".\\src\\nested\\\\file.ts")).toBe("src/nested/file.ts");
    expect(isIgnoredPath("package-lock.json")).toBe(true);
    expect(isIgnoredPath("apps/web/package-lock.json")).toBe(true);
    expect(isIgnoredPath("dist/gardener.mjs")).toBe(true);
    expect(isIgnoredPath("src/bundle.min.js")).toBe(true);
    expect(isIgnoredPath("src/types.d.ts")).toBe(true);
    expect(isIgnoredPath("src/auth.ts")).toBe(false);
    expect(isIgnoredPath("src/legacy/old.ts", ["src/legacy/**"])).toBe(true);
  });

  it("classifies test, CLI/script, and doc paths accurately", () => {
    expect(isTestFile("src/auth.test.ts")).toBe(true);
    expect(isTestFile("src/__mocks__/db.ts")).toBe(true);
    expect(isTestFile("tests/unit/a.py")).toBe(true);
    expect(isTestFile("pkg/auth_test.go")).toBe(true);
    expect(isTestFile("src/auth.ts")).toBe(false);

    expect(isCliOrScriptFile("src/cli.ts")).toBe(true);
    expect(isCliOrScriptFile("scripts/build.mjs")).toBe(true);
    expect(isCliOrScriptFile("bin/run.js")).toBe(true);
    expect(isCliOrScriptFile("src/client.ts")).toBe(false);

    expect(isDocOrMarkdownFile("README.md")).toBe(true);
    expect(isDocOrMarkdownFile("docs/guide.ts")).toBe(true);
    expect(isDocOrMarkdownFile("src/doc-parser.ts")).toBe(false);
  });

  it("skips binary files, oversized files, and symlinks safely", () => {
    const dir = createTempDir("gardener-filter-");
    const binPath = join(dir, "bin.dat");
    writeFileSync(binPath, Buffer.from([0x61, 0x00, 0x62]));
    expect(readSafeTextFile(binPath, 250)).toEqual({ ok: false, reason: "binary" });

    const bigPath = join(dir, "big.ts");
    writeFileSync(bigPath, "a".repeat(3000), "utf8");
    expect(readSafeTextFile(bigPath, 1)).toEqual({ ok: false, reason: "too-large" });

    const txtPath = join(dir, "ok.ts");
    writeFileSync(txtPath, "a\r\nb\r\n", "utf8");
    expect(readSafeTextFile(txtPath, 250)).toEqual({ ok: true, content: "a\nb\n" });

    const linkPath = join(dir, "link.ts");
    try {
      symlinkSync(txtPath, linkPath);
      expect(readSafeTextFile(linkPath, 250)).toEqual({ ok: false, reason: "symlink" });
    } catch {
      // Expected on Windows environments without Developer Mode symlink privilege.
    }
  });
});

describe("collectGitDiff integration", () => {
  it("fails open cleanly on non-git directories", () => {
    const dir = createTempDir("gardener-nongit-");
    const res = collectGitDiff(dir, DEFAULT_ENGINE_OPTIONS);
    expect(res.skipReason).toBe("not-a-git-repo");
    expect(res.files).toEqual([]);
  });

  it("handles unborn HEAD and updates diffHash when untracked files change", () => {
    const dir = createTempDir("gardener-unborn-");
    initRepo(dir);

    const stagedPath = join(dir, "a.ts");
    writeFileSync(stagedPath, "export const a = 1;\n", "utf8");
    git(dir, "add", "a.ts");

    const untrackedPath = join(dir, "new-file.ts");
    writeFileSync(untrackedPath, "const x = 1;\n", "utf8");

    const first = collectGitDiff(dir, DEFAULT_ENGINE_OPTIONS);
    expect(first.skipReason).toBeUndefined();
    expect(first.files.map((f) => f.filePath)).toEqual(["a.ts", "new-file.ts"]);

    writeFileSync(untrackedPath, "const x = 2;\n", "utf8");
    const second = collectGitDiff(dir, DEFAULT_ENGINE_OPTIONS);
    expect(second.diffHash).not.toBe(first.diffHash);
  });

  it("enforces maxChangedFiles cap", () => {
    const dir = createTempDir("gardener-cap-");
    initRepo(dir);
    writeFileSync(join(dir, "init.ts"), "export const init = 1;\n", "utf8");
    git(dir, "add", "init.ts");
    git(dir, "commit", "-m", "init");

    writeFileSync(join(dir, "f1.ts"), "const a = 1;\n", "utf8");
    writeFileSync(join(dir, "f2.ts"), "const b = 2;\n", "utf8");
    writeFileSync(join(dir, "f3.ts"), "const c = 3;\n", "utf8");

    const res = collectGitDiff(dir, {
      ...DEFAULT_ENGINE_OPTIONS,
      limits: { ...DEFAULT_ENGINE_OPTIONS.limits, maxChangedFiles: 2 },
    });
    expect(res.skipReason).toBe("max-changed-files-exceeded");
    expect(res.files).toEqual([]);
  });
});
