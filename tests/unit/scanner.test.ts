import { describe, expect, it } from "vitest";
import { scanContent } from "../../src/scanner/blocks.js";
import { lexFile } from "../../src/scanner/lexer.js";

describe("extension-aware comment lexing & token spans", () => {
  it("keeps Python floor division (//) as code and strips # comments", () => {
    const src = [
      "def divide(a, b):",
      "    # compute quotient",
      "    return a // b  # inline",
    ].join("\n");

    const lexed = lexFile("math.py", src);
    expect(lexed.codeLines[2]?.trim()).toBe("return a // b");
    expect(lexed.commentTokens.map((c) => c.text)).toEqual(["# compute quotient", "# inline"]);
    expect(lexed.commentOnlyLines.has(2)).toBe(true);
    expect(lexed.commentOnlyLines.has(3)).toBe(false);
  });

  it("keeps JS/TS private fields (#token) and Rust attributes (#[derive]) as code", () => {
    const tsSrc = [
      "class Auth {",
      "  #token = 'secret';",
      "  get() { return this.#token; }",
      "}",
    ].join("\n");
    const tsLexed = lexFile("auth.ts", tsSrc);
    expect(tsLexed.codeLines[1]).toContain("#token =");
    expect(tsLexed.commentTokens).toHaveLength(0);

    const rsSrc = [
      "#[derive(Debug, Clone)]",
      "struct Item { id: u32 }",
    ].join("\n");
    const rsLexed = lexFile("item.rs", rsSrc);
    expect(rsLexed.codeLines[0]).toContain("#[derive(Debug, Clone)]");
    expect(rsLexed.commentTokens).toHaveLength(0);
  });

  it("supports //, /* */, and # comments in PHP", () => {
    const php = [
      "<?php",
      "// c-line",
      "# hash-line",
      "/* block */ $x = 1;",
    ].join("\n");
    const lexed = lexFile("app.php", php);
    expect(lexed.commentTokens.map((c) => c.text)).toEqual(["// c-line", "# hash-line", "/* block */"]);
    expect(lexed.codeLines[3]?.trim()).toBe("$x = 1;");
  });

  it("preserves exact 1-based line and column offsets for codeLines, commentTokens, and stringTokens", () => {
    const src = `const msg = "TODO"; // @ts-ignore`;
    const lexed = lexFile("a.ts", src);
    expect(lexed.stringTokens[0]).toMatchObject({ line: 1, col: 13, text: '"TODO"' });
    expect(lexed.commentTokens[0]).toMatchObject({ line: 1, col: 21, text: "// @ts-ignore" });
    expect(lexed.codeLines[0]?.length).toBe(src.length);
  });
});

describe("multi-language lexer torture tests", () => {
  it("handles JS/TS regex literals with //, }, quotes, and [...] classes vs division", () => {
    const src = [
      "function check(s: string, a: number, b: number, c: number) {",
      "  const url = /https?:\\/\\//i;",
      "  const brace = /[}]/g;",
      `  const quotes = /['"]/g;`,
      "  const div = a / b / c;",
      "  try {",
      "    return url.test(s) && brace.test(s) && quotes.test(s) ? div : 0;",
      "  } catch (e) {}",
      "}",
    ].join("\n");

    const scanned = scanContent("regex.ts", src);
    expect(scanned.braceDesynced).toBe(false);
    expect(scanned.commentTokens).toHaveLength(0);
    expect(scanned.codeLines[4]).toContain("a / b / c");
    expect(scanned.catchBlocks).toHaveLength(1);
    expect(scanned.catchBlocks[0]?.startLine).toBe(8);
    expect(scanned.catchBlocks[0]?.bodyCodeLines).toHaveLength(0);
  });

  it("bails out safely on division before newline (never eats across lines as regex)", () => {
    const src = [
      "const x = a /",
      "  b;",
      "try { work(); } catch (e) {}",
    ].join("\n");
    const scanned = scanContent("div.ts", src);
    expect(scanned.braceDesynced).toBe(false);
    expect(scanned.catchBlocks).toHaveLength(1);
  });

  it("handles nested JS/TS template literals with object braces inside interpolations around try/catch", () => {
    const src = [
      "function render(x: string) {",
      "  try {",
      '    const msg = `outer ${ { a: 1 } } ${`inner ${ { b: "}" } }`}`;',
      "    return msg + x;",
      "  } catch (e) {}",
      "}",
    ].join("\n");

    const scanned = scanContent("tpl.ts", src);
    expect(scanned.braceDesynced).toBe(false);
    expect(scanned.catchBlocks).toHaveLength(1);
    expect(scanned.catchBlocks[0]?.startLine).toBe(5);
    expect(scanned.catchBlocks[0]?.bodyCodeLines).toHaveLength(0);
  });

  it("handles Go backtick raw strings with backslashes, quotes, and braces", () => {
    const src = [
      "package main",
      "func demo() string {",
      "  a := `\\`",
      "  b := `}`",
      "  c := `catch (e) {}`",
      "  return a + b + c",
      "}",
    ].join("\n");

    const scanned = scanContent("main.go", src);
    expect(scanned.braceDesynced).toBe(false);
    expect(scanned.catchBlocks).toHaveLength(0);
    expect(scanned.stringTokens.map((s) => s.text)).toEqual(["`\\`", "`}`", "`catch (e) {}`"]);
  });

  it("handles Rust raw strings, nested block comments, lifetimes, and char literals", () => {
    const src = [
      "fn foo<'a>(x: &'a str) -> &'static str {",
      '  let a = r#"}"#;',
      '  let b = r##"/* not a comment */"##;',
      "  let c = '}';",
      "  let d = '\\n';",
      "  let e = '\\'';",
      "  /* outer /* inner } */ still comment */",
      '  "ok"',
      "}",
    ].join("\n");

    const scanned = scanContent("lib.rs", src);
    expect(scanned.braceDesynced).toBe(false);
    expect(scanned.codeLines[0]).toContain("fn foo<'a>(x: &'a str) -> &'static str");
    expect(scanned.commentTokens.map((c) => c.text)).toEqual(["/* outer /* inner } */ still comment */"]);
    expect(scanned.stringTokens.some((s) => s.text === 'r#"}"#')).toBe(true);
    expect(scanned.stringTokens.some((s) => s.text === 'r##"/* not a comment */"##')).toBe(true);
  });

  it("handles C# verbatim strings with doubled quotes and literal backslashes", () => {
    const src = [
      "class Demo {",
      "  void Run() {",
      '    var p = @"C:\\dir\\file ""}";',
      "    try { Work(p); } catch (Exception) {}",
      "  }",
      "}",
    ].join("\n");

    const scanned = scanContent("Demo.cs", src);
    expect(scanned.braceDesynced).toBe(false);
    expect(scanned.catchBlocks).toHaveLength(1);
    expect(scanned.stringTokens[0]?.text).toBe('@"C:\\dir\\file ""}"');
  });
});

describe("block extraction & braceDesynced fail-open guard", () => {
  it("sets braceDesynced = true on unbalanced opening or closing braces without throwing", () => {
    const unclosed = scanContent("bad1.ts", "function a() {\n  try { x(); } catch (e) {}\n");
    expect(unclosed.braceDesynced).toBe(true);

    const extraClose = scanContent("bad2.ts", "function a() {}\n}\ntry { x(); } catch (e) {}\n");
    expect(extraClose.braceDesynced).toBe(true);
  });

  it("extracts Python except blocks, abstract classes, Protocol classes, and @abstractmethod", () => {
    const src = [
      "from abc import ABC, abstractmethod",
      "from typing import Protocol",
      "",
      "class Base(ABC):",
      "    @abstractmethod",
      "    def run(self):",
      "        raise NotImplementedError",
      "",
      "class Greeter(Protocol):",
      "    def greet(self) -> str:",
      "        raise NotImplementedError",
      "",
      "def fetch():",
      "    try:",
      "        return work()",
      "    except ValueError:",
      "        pass",
    ].join("\n");

    const scanned = scanContent("service.py", src);
    expect(scanned.braceDesynced).toBe(false);
    expect(scanned.functionBlocks.find((f) => f.name === "run")?.isAbstractOrProtocol).toBe(true);
    expect(scanned.functionBlocks.find((f) => f.name === "greet")?.isAbstractOrProtocol).toBe(true);
    expect(scanned.functionBlocks.find((f) => f.name === "fetch")?.isAbstractOrProtocol).toBe(false);
    expect(scanned.catchBlocks).toHaveLength(1);
    expect(scanned.catchBlocks[0]).toMatchObject({
      startLine: 16,
      bodyCodeLines: [],
      enclosingFunctionName: "fetch",
    });
  });
});
