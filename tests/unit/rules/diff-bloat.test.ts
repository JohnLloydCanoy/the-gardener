import { describe, expect, it } from "vitest";
import { runRules } from "../../../src/rules/index.js";
import { scanContent } from "../../../src/scanner/blocks.js";
import { DEFAULT_ENGINE_OPTIONS, type DiffFile, type LineRange } from "../../../src/types.js";

function evalFile(filePath: string, content: string, changedRanges?: LineRange[]) {
  const lines = content.split("\n");
  const ranges = changedRanges ?? [{ start: 1, end: lines.length }];
  const diffFile: DiffFile = {
    filePath,
    absolutePath: filePath,
    status: "modified",
    changedRanges: ranges,
    addedLineCount: ranges.reduce((s, r) => s + (r.end - r.start + 1), 0),
    content,
    lineCount: lines.length,
  };
  return runRules(scanContent(filePath, content), diffFile, DEFAULT_ENGINE_OPTIONS);
}

describe("diff-bloat/stray-debugger", () => {
  it("flags debugger in TS/JS and breakpoint()/pdb.set_trace() in Python", () => {
    const tsFindings = evalFile("src/app.ts", "function run() {\n  debugger;\n}\n");
    expect(tsFindings).toHaveLength(1);
    expect(tsFindings[0]).toMatchObject({
      ruleId: "diff-bloat/stray-debugger",
      severity: "error",
      line: 2,
    });

    const pyFindings = evalFile("src/app.py", "def run():\n    breakpoint()\n    pdb.set_trace()\n");
    expect(pyFindings.map((f) => f.ruleId)).toEqual([
      "diff-bloat/stray-debugger",
      "diff-bloat/stray-debugger",
    ]);
  });

  it("ignores debugger mentions inside strings and comments", () => {
    const src = [
      "// do not leave debugger statements",
      'const msg = "debugger and breakpoint()";',
    ].join("\n");
    expect(evalFile("src/app.ts", src)).toHaveLength(0);
  });
});

describe("diff-bloat/stray-debug-log", () => {
  it("warns on console.log/debug in TS and print() in Python production files", () => {
    const tsFindings = evalFile(
      "src/service.ts",
      "console.log('hi');\nconsole.debug('dbg');\nconsole.error('err');\nconsole.warn('w');\n",
    );
    expect(tsFindings.map((f) => [f.ruleId, f.severity, f.line])).toEqual([
      ["diff-bloat/stray-debug-log", "warn", 1],
      ["diff-bloat/stray-debug-log", "warn", 2],
    ]);

    const pyFindings = evalFile("src/service.py", "print('hi')\nlogger.print('ok')\n");
    expect(pyFindings).toHaveLength(1);
    expect(pyFindings[0]).toMatchObject({ ruleId: "diff-bloat/stray-debug-log", line: 1 });
  });

  it("skips test files, scripts, bin, and cli entrypoints", () => {
    expect(evalFile("src/service.test.ts", "console.log('ok');\n")).toHaveLength(0);
    expect(evalFile("scripts/build.mjs", "console.log('ok');\n")).toHaveLength(0);
    expect(evalFile("src/cli.ts", "console.log('ok');\n")).toHaveLength(0);
    expect(evalFile("tests/test_api.py", "print('ok')\n")).toHaveLength(0);
  });
});

describe("diff-bloat/excessive-comment-churn", () => {
  it("warns when an added hunk has >= 12 lines and > 60% inline comments", () => {
    const lines = [
      "// comment 1",
      "// comment 2",
      "// comment 3",
      "// comment 4",
      "// comment 5",
      "// comment 6",
      "// comment 7",
      "// comment 8",
      "const a = 1;",
      "const b = 2;",
      "const c = 3;",
      "const d = 4;",
    ];
    const findings = evalFile("src/app.ts", lines.join("\n"));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      ruleId: "diff-bloat/excessive-comment-churn",
      severity: "warn",
      line: 1,
    });
  });

  it("excludes JSDoc blocks, Python docstrings, license headers, and markdown docs", () => {
    const jsdoc = [
      "/**",
      " * line 1",
      " * line 2",
      " * line 3",
      " * line 4",
      " * line 5",
      " * line 6",
      " * line 7",
      " * line 8",
      " * line 9",
      " */",
      "export const x = 1;",
    ].join("\n");
    expect(evalFile("src/app.ts", jsdoc)).toHaveLength(0);

    const pyDoc = [
      '"""',
      "Doc 1",
      "Doc 2",
      "Doc 3",
      "Doc 4",
      "Doc 5",
      "Doc 6",
      "Doc 7",
      "Doc 8",
      '"""',
      "def run():",
      "    return 1",
    ].join("\n");
    expect(evalFile("src/app.py", pyDoc)).toHaveLength(0);

    const license = [
      "// Copyright 2026 Example",
      "// MIT License",
      "// line 3",
      "// line 4",
      "// line 5",
      "// line 6",
      "// line 7",
      "// line 8",
      "export const a = 1;",
      "export const b = 2;",
      "export const c = 3;",
      "export const d = 4;",
    ].join("\n");
    // Only the first 2 lines are marked as license comments; lines 3-8 are 6/12 = 50% <= 60%.
    expect(evalFile("src/lic.ts", license)).toHaveLength(0);
    expect(evalFile("docs/notes.md", "// a\n".repeat(14))).toHaveLength(0);
  });
});
