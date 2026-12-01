import { describe, expect, it } from "vitest";
import { runRules } from "../../../src/rules/index.js";
import { scanContent } from "../../../src/scanner/blocks.js";
import {
  DEFAULT_ENGINE_OPTIONS,
  type DiffFile,
  type EngineOptions,
  type LineRange,
} from "../../../src/types.js";

function evalFile(
  filePath: string,
  content: string,
  changedRanges?: LineRange[],
  overrides: Partial<EngineOptions> = {},
) {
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
  const scanned = scanContent(filePath, content);
  return runRules(scanned, diffFile, { ...DEFAULT_ENGINE_OPTIONS, ...overrides });
}

describe("silent-errors/empty-catch", () => {
  it("flags empty catch blocks in TypeScript and Python (pass and ellipsis)", () => {
    const tsFindings = evalFile("src/auth.ts", "try {\n  run();\n} catch (e) {}\n");
    expect(tsFindings).toHaveLength(1);
    expect(tsFindings[0]).toMatchObject({
      ruleId: "silent-errors/empty-catch",
      severity: "error",
      line: 3,
    });

    const pyFindings = evalFile(
      "src/auth.py",
      "try:\n    run()\nexcept Exception:\n    pass\n\ntry:\n    run()\nexcept KeyError:\n    ...\n",
    );
    expect(pyFindings.map((f) => f.ruleId)).toEqual([
      "silent-errors/empty-catch",
      "silent-errors/empty-catch",
    ]);
  });

  it("flags commented-only catch by default but allows intentional/expected and allowCommentedCatch", () => {
    const src = "try {\n  run();\n} catch (e) {\n  // ignore for now\n}\n";
    expect(evalFile("src/a.ts", src)).toHaveLength(1);
    expect(evalFile("src/a.ts", src, undefined, { allowCommentedCatch: true })).toHaveLength(0);

    const intentional = "try {\n  run();\n} catch (e) {\n  // intentional cleanup failure\n}\n";
    expect(evalFile("src/a.ts", intentional)).toHaveLength(0);

    const ignored =
      "// gardener-ignore-next-line silent-errors/empty-catch -- expected\ntry { run(); } catch (e) {}\n";
    expect(evalFile("src/a.ts", ignored)).toHaveLength(0);
  });

  it("ignores untouched empty catch blocks outside changedRanges", () => {
    const src = [
      "function oldFn() {",
      "  try { a(); } catch (e) {}",
      "}",
      "export const added = 42;",
    ].join("\n");
    expect(evalFile("src/a.ts", src, [{ start: 4, end: 4 }])).toHaveLength(0);
  });

  it("fails open when braceDesynced is true", () => {
    const src = "function broken() {\n  try { a(); } catch (e) {}\n";
    expect(evalFile("src/a.ts", src)).toHaveLength(0);
  });
});

describe("silent-errors/swallowed-error", () => {
  it("warns on bare fallback returns in TS and Python (including empty string)", () => {
    const tsSrc = [
      "function fetchUser() {",
      "  try { return load(); } catch (e) { return null; }",
      "}",
      "function fetchText() {",
      '  try { return load(); } catch (e) { return ""; }',
      "}",
    ].join("\n");
    const tsFindings = evalFile("src/user.ts", tsSrc);
    expect(tsFindings.map((f) => [f.ruleId, f.severity])).toEqual([
      ["silent-errors/swallowed-error", "warn"],
      ["silent-errors/swallowed-error", "warn"],
    ]);

    const pySrc = "def load():\n    try:\n        return fetch()\n    except Exception:\n        return None\n";
    const pyFindings = evalFile("src/user.py", pySrc);
    expect(pyFindings).toHaveLength(1);
    expect(pyFindings[0]).toMatchObject({ ruleId: "silent-errors/swallowed-error", severity: "warn" });
  });

  it("allows catch blocks that log, rethrow, or live inside tryParse/safe/isValid helpers", () => {
    const logged = [
      "function fetchUser() {",
      "  try { return load(); } catch (e) { console.error(e); return null; }",
      "}",
      "function tryParseJson(s: string) {",
      "  try { return JSON.parse(s); } catch (e) { return null; }",
      "}",
      "function safeRead() {",
      "  try { return read(); } catch (e) { return []; }",
      "}",
      "function isValidDate(v: string) {",
      "  try { parse(v); return true; } catch (e) { return false; }",
      "}",
    ].join("\n");
    expect(evalFile("src/util.ts", logged)).toHaveLength(0);
  });
});
