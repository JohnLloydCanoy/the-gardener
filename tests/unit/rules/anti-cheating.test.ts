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

describe("anti-cheating/safety-suppression", () => {
  it("flags @ts-ignore, bare @ts-expect-error, eslint-disable, bare # type: ignore, and bare # noqa", () => {
    const tsSrc = [
      "// @ts-ignore",
      "// @ts-expect-error",
      "/* eslint-disable no-console */",
      "export const x = 1;",
    ].join("\n");
    const tsFindings = evalFile("src/a.ts", tsSrc);
    expect(tsFindings.map((f) => [f.ruleId, f.severity, f.line])).toEqual([
      ["anti-cheating/safety-suppression", "error", 1],
      ["anti-cheating/safety-suppression", "error", 2],
      ["anti-cheating/safety-suppression", "error", 3],
    ]);

    const pySrc = [
      "x = get_val()  # type: ignore",
      "y = other()  # noqa",
    ].join("\n");
    const pyFindings = evalFile("src/a.py", pySrc);
    expect(pyFindings.map((f) => f.line)).toEqual([1, 2]);
  });

  it("allows explained @ts-expect-error, coded # type: ignore[code], coded # noqa: E501, and strings", () => {
    const tsSrc = [
      "// @ts-expect-error testing invalid null payload",
      'const doc = "@ts-ignore eslint-disable # type: ignore # noqa";',
    ].join("\n");
    expect(evalFile("src/a.ts", tsSrc)).toHaveLength(0);

    const pySrc = [
      "x = val()  # type: ignore[arg-type]",
      "y = val()  # noqa: F401",
      's = "# type: ignore # noqa"',
    ].join("\n");
    expect(evalFile("src/a.py", pySrc)).toHaveLength(0);
  });
});

describe("anti-cheating/unsafe-type-cast", () => {
  it("warns on `as any` in production .ts/.tsx files and skips test/mock files and strings", () => {
    const prod = 'const x = raw as any;\nconst s = "as any";\n// as any\n';
    const findings = evalFile("src/auth.ts", prod);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      ruleId: "anti-cheating/unsafe-type-cast",
      severity: "warn",
      line: 1,
    });

    expect(evalFile("src/auth.test.ts", "const x = raw as any;\n")).toHaveLength(0);
    expect(evalFile("src/__mocks__/auth.ts", "const x = raw as any;\n")).toHaveLength(0);
    expect(evalFile("tests/helper.ts", "const x = raw as any;\n")).toHaveLength(0);
  });
});

describe("anti-cheating/skipped-test", () => {
  it("flags unconditional skipped tests in JS/TS and Python while allowing conditional skips and strings", () => {
    const tsSrc = [
      'it.skip("broken", () => {});',
      'test.skip("later", () => {});',
      'describe.skip("suite", () => {});',
      'xit("old", () => {});',
      'xdescribe("old suite", () => {});',
      'it.skipIf(process.platform === "win32")("unix only", () => {});',
      'const text = "it.skip()";',
    ].join("\n");
    const tsFindings = evalFile("tests/auth.test.ts", tsSrc);
    expect(tsFindings.map((f) => [f.ruleId, f.line])).toEqual([
      ["anti-cheating/skipped-test", 1],
      ["anti-cheating/skipped-test", 2],
      ["anti-cheating/skipped-test", 3],
      ["anti-cheating/skipped-test", 4],
      ["anti-cheating/skipped-test", 5],
    ]);

    const pySrc = [
      '@pytest.mark.skip(reason="flaky")',
      "def test_a(): pass",
      '@pytest.mark.skipif(True, reason="linux only")',
      "def test_b(): pass",
      '@unittest.skip("wip")',
      "def test_c(): pass",
      '@unittest.skipIf(True, "ok")',
      "def test_d(): pass",
    ].join("\n");
    const pyFindings = evalFile("tests/test_auth.py", pySrc);
    expect(pyFindings.map((f) => f.line)).toEqual([1, 5]);
  });
});

describe("anti-cheating/unimplemented-stub", () => {
  it("flags TODO/Not implemented throws, non-abstract Python NotImplementedError, and TODO-only empty functions", () => {
    const tsSrc = [
      'function a() { throw new Error("TODO: finish auth"); }',
      'function b() { throw new Error("Not implemented yet"); }',
      "function c() {",
      "  // TODO: implement",
      "}",
      "function d() {",
      "  // TODO: optimize later",
      "  return 42;",
      "}",
    ].join("\n");
    const tsFindings = evalFile("src/stubs.ts", tsSrc);
    expect(tsFindings.map((f) => [f.ruleId, f.line])).toEqual([
      ["anti-cheating/unimplemented-stub", 1],
      ["anti-cheating/unimplemented-stub", 2],
      ["anti-cheating/unimplemented-stub", 4],
    ]);
  });

  it("allows raise NotImplementedError inside @abstractmethod, ABC, and Protocol but flags concrete functions", () => {
    const pySrc = [
      "from abc import ABC, abstractmethod",
      "from typing import Protocol",
      "",
      "class Base(ABC):",
      "    @abstractmethod",
      "    def handle(self):",
      "        raise NotImplementedError",
      "",
      "class Runner(Protocol):",
      "    def run(self):",
      "        raise NotImplementedError",
      "",
      "def concrete_fn():",
      "    raise NotImplementedError",
    ].join("\n");

    const findings = evalFile("src/svc.py", pySrc);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      ruleId: "anti-cheating/unimplemented-stub",
      severity: "error",
      line: 14,
    });
  });

  it("fails open on empty-body TODO check when braceDesynced is true", () => {
    const broken = "function broken() {\n  function inner() {\n    // TODO: implement\n  }\n";
    expect(evalFile("src/broken.ts", broken)).toHaveLength(0);
  });
});
