import { describe, expect, it } from "vitest";
import { runRules } from "../../src/rules/index.js";
import { isGardenerDirectiveComment, isSuppressed } from "../../src/rules/suppressions.js";
import { scanContent } from "../../src/scanner/blocks.js";
import { DEFAULT_ENGINE_OPTIONS, type DiffFile } from "../../src/types.js";

function evalFile(filePath: string, content: string) {
  const lines = content.split("\n");
  const diffFile: DiffFile = {
    filePath,
    absolutePath: filePath,
    status: "modified",
    changedRanges: [{ start: 1, end: lines.length }],
    addedLineCount: lines.length,
    content,
    lineCount: lines.length,
  };
  return runRules(scanContent(filePath, content), diffFile, DEFAULT_ENGINE_OPTIONS);
}

describe("gardener-ignore-next-line", () => {
  it("suppresses single, comma-separated, and whitespace-separated rule IDs across //, #, and /* */", () => {
    const tsSingle = [
      "// gardener-ignore-next-line diff-bloat/stray-debugger -- debug harness",
      "debugger;",
    ].join("\n");
    expect(evalFile("src/a.ts", tsSingle)).toHaveLength(0);

    const tsComma = [
      "// gardener-ignore-next-line silent-errors/empty-catch, diff-bloat/stray-debugger -- test",
      "try { debugger; } catch (e) {}",
    ].join("\n");
    expect(evalFile("src/b.ts", tsComma)).toHaveLength(0);

    const tsSpace = [
      "/* gardener-ignore-next-line silent-errors/empty-catch diff-bloat/stray-debugger -- multi */",
      "try { debugger; } catch (e) {}",
    ].join("\n");
    expect(evalFile("src/c.ts", tsSpace)).toHaveLength(0);

    const pyHash = [
      "# gardener-ignore-next-line diff-bloat/stray-debugger -- interactive script",
      "breakpoint()",
    ].join("\n");
    expect(evalFile("src/d.py", pyHash)).toHaveLength(0);

    const tsBlockMulti = [
      "/*",
      " * gardener-ignore-next-line silent-errors/empty-catch -- intentional",
      " */",
      "try { run(); } catch (e) {}",
    ].join("\n");
    expect(evalFile("src/e.ts", tsBlockMulti)).toHaveLength(0);
  });

  it("supports stacked consecutive directives targeting the next non-directive line", () => {
    const stacked = [
      "// gardener-ignore-next-line silent-errors/empty-catch -- intentional cleanup",
      "// gardener-ignore-next-line diff-bloat/stray-debugger -- temporary probe",
      "try { debugger; } catch (e) {}",
    ].join("\n");
    expect(evalFile("src/stacked.ts", stacked)).toHaveLength(0);
  });

  it("does not cross blank lines, does not skip non-directive comments, and ignores bare or mismatched directives", () => {
    const acrossBlank = [
      "// gardener-ignore-next-line diff-bloat/stray-debugger -- separated by blank line",
      "",
      "debugger;",
    ].join("\n");
    expect(evalFile("src/blank.ts", acrossBlank).map((f) => f.ruleId)).toEqual([
      "diff-bloat/stray-debugger",
    ]);

    const bareDirective = ["// gardener-ignore-next-line -- no rule id", "debugger;"].join("\n");
    expect(evalFile("src/bare.ts", bareDirective).map((f) => f.ruleId)).toEqual([
      "diff-bloat/stray-debugger",
    ]);

    const mismatched = [
      "// gardener-ignore-next-line silent-errors/empty-catch -- wrong rule",
      "debugger;",
    ].join("\n");
    expect(evalFile("src/mismatch.ts", mismatched).map((f) => f.ruleId)).toEqual([
      "diff-bloat/stray-debugger",
    ]);

    const unknownRule = [
      "// gardener-ignore-next-line unknown/future-rule",
      "debugger;",
    ].join("\n");
    expect(evalFile("src/unknown.ts", unknownRule).map((f) => f.ruleId)).toEqual([
      "diff-bloat/stray-debugger",
    ]);

    const nonDirectiveComment = [
      "// gardener-ignore-next-line diff-bloat/stray-debugger -- does not skip comments",
      "// normal comment",
      "debugger;",
    ].join("\n");
    expect(evalFile("src/comment-gap.ts", nonDirectiveComment).map((f) => f.ruleId)).toEqual([
      "diff-bloat/stray-debugger",
    ]);
  });

  it("prevents -- reason text mentioning @ts-ignore or eslint-disable from self-flagging", () => {
    const tsSrc = [
      "// gardener-ignore-next-line anti-cheating/safety-suppression -- legacy SDK requires @ts-ignore",
      "// @ts-ignore",
      "export const x = 1;",
    ].join("\n");
    expect(evalFile("src/sdk.ts", tsSrc)).toHaveLength(0);

    const pySrc = [
      "# gardener-ignore-next-line anti-cheating/safety-suppression -- legacy code uses # noqa",
      "value = 1  # noqa",
    ].join("\n");
    expect(evalFile("src/sdk.py", pySrc)).toHaveLength(0);

    expect(isGardenerDirectiveComment("// gardener-ignore-next-line anti-cheating/safety-suppression")).toBe(
      true,
    );
    expect(isGardenerDirectiveComment("// @ts-ignore gardener-ignore-next-line")).toBe(false);
  });
});

describe("gardener-ignore-file", () => {
  it("suppresses all rules when placed in lines 1..10, or only listed rules when rule-scoped", () => {
    const fileWide = [
      "// header line 1",
      "// gardener-ignore-file -- generated fixture",
      "debugger;",
      "try { run(); } catch (e) {}",
    ].join("\n");
    expect(evalFile("src/gen.ts", fileWide)).toHaveLength(0);

    const ruleScoped = [
      "// gardener-ignore-file diff-bloat/stray-debugger -- debug helper",
      "debugger;",
      "try { run(); } catch (e) {}",
    ].join("\n");
    expect(evalFile("src/scoped.ts", ruleScoped).map((f) => f.ruleId)).toEqual([
      "silent-errors/empty-catch",
    ]);

    const line10 = [
      ...Array.from({ length: 9 }, (_, i) => `const v${i} = ${i};`),
      "// gardener-ignore-file",
      "debugger;",
    ].join("\n");
    expect(evalFile("src/line10.ts", line10)).toHaveLength(0);
  });

  it("ignores gardener-ignore-file placed on line 11 or later", () => {
    const line11 = [
      ...Array.from({ length: 10 }, (_, i) => `const v${i} = ${i};`),
      "// gardener-ignore-file",
      "debugger;",
    ].join("\n");
    expect(evalFile("src/line11.ts", line11).map((f) => f.ruleId)).toEqual([
      "diff-bloat/stray-debugger",
    ]);
  });

  it("never treats string literals containing directives as suppressions", () => {
    const src = [
      'const a = "// gardener-ignore-file";',
      'const b = "// gardener-ignore-next-line diff-bloat/stray-debugger";',
      "debugger;",
    ].join("\n");
    const findings = evalFile("src/strings.ts", src);
    expect(findings.map((f) => [f.ruleId, f.line])).toEqual([["diff-bloat/stray-debugger", 3]]);

    const scanned = scanContent("src/strings.ts", src);
    expect(isSuppressed(scanned, findings[0]!)).toBe(false);
  });
});
