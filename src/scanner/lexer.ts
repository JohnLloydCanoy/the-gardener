import { extname } from "node:path";
import type { SyntaxFamily, TokenSpan } from "../types.js";
import { normalizeLineEndings } from "../git/filter.js";

export type CommentStyle = "c-style" | "hash" | "both";

export interface LanguageProfile {
  extension: string;
  syntaxFamily: SyntaxFamily;
  commentStyle: CommentStyle;
  isJsTs: boolean;
  isPython: boolean;
  isGo: boolean;
  isRust: boolean;
  isCSharp: boolean;
}

export interface LexedFile {
  filePath: string;
  extension: string;
  syntaxFamily: SyntaxFamily;
  lines: string[];
  codeLines: string[];
  commentTokens: TokenSpan[];
  stringTokens: TokenSpan[];
  commentOnlyLines: Set<number>;
  docCommentLines: Set<number>;
}

const JSTS_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const C_BRACE_EXTS = new Set([
  ".java",
  ".kt",
  ".c",
  ".cpp",
  ".h",
  ".hpp",
  ".swift",
  ".dart",
  ".scala",
]);
const HASH_GENERIC_EXTS = new Set([".rb", ".sh", ".bash", ".zsh", ".yml", ".yaml", ".toml"]);

const VALUE_EXPECTING_KEYWORDS = new Set([
  "return",
  "throw",
  "case",
  "in",
  "of",
  "typeof",
  "void",
  "delete",
  "await",
  "yield",
  "new",
  "else",
  "do",
]);

const REGEX_PRECEDING_OPS = new Set([
  "(",
  "[",
  "{",
  "}",
  ",",
  ";",
  ":",
  "=",
  "!",
  "?",
  "&",
  "|",
  "^",
  "~",
  "+",
  "-",
  "*",
  "%",
  "<",
  ">",
  "/",
]);

const RUST_CHAR_LITERAL_RE =
  /^'(?:\\(?:[nrt0'"\\]|x[0-9a-fA-F]{2}|u\{[0-9a-fA-F_]{1,6}\})|[^'\\\r\n])'/;
const RUST_RAW_STRING_START_RE = /^(?:b|c)?r(#*)"/;
const PY_PREFIX_TRIPLE_RE = /^[rRbBuUfF]{0,2}("""|''')/;
const LICENSE_HEADER_RE =
  /copyright|spdx-license-identifier|licensed under|mit license|apache license/i;

export function getLanguageProfile(filePath: string): LanguageProfile {
  const extension = extname(filePath).toLowerCase();
  const base = {
    extension,
    isJsTs: false,
    isPython: false,
    isGo: false,
    isRust: false,
    isCSharp: false,
  };

  if (JSTS_EXTS.has(extension)) {
    return { ...base, syntaxFamily: "brace", commentStyle: "c-style", isJsTs: true };
  }
  if (extension === ".go") {
    return { ...base, syntaxFamily: "brace", commentStyle: "c-style", isGo: true };
  }
  if (extension === ".rs") {
    return { ...base, syntaxFamily: "brace", commentStyle: "c-style", isRust: true };
  }
  if (extension === ".cs") {
    return { ...base, syntaxFamily: "brace", commentStyle: "c-style", isCSharp: true };
  }
  if (extension === ".php") {
    return { ...base, syntaxFamily: "brace", commentStyle: "both" };
  }
  if (C_BRACE_EXTS.has(extension)) {
    return { ...base, syntaxFamily: "brace", commentStyle: "c-style" };
  }
  if (extension === ".py" || extension === ".pyi") {
    return { ...base, syntaxFamily: "python", commentStyle: "hash", isPython: true };
  }
  if (HASH_GENERIC_EXTS.has(extension)) {
    return { ...base, syntaxFamily: "generic", commentStyle: "hash" };
  }
  return { ...base, syntaxFamily: "generic", commentStyle: "c-style" };
}

type LexFrame =
  | { kind: "code" }
  | { kind: "template"; startLine: number; startCol: number; text: string }
  | { kind: "template-expr"; braceDepth: number };

type SigTokenKind = "start" | "value-keyword" | "value";

class LexerCursor {
  readonly content: string;
  readonly profile: LanguageProfile;
  readonly codeChars: string[] = [];
  readonly commentTokens: TokenSpan[] = [];
  readonly stringTokens: TokenSpan[] = [];
  readonly docCommentLines = new Set<number>();
  readonly stack: LexFrame[] = [{ kind: "code" }];
  pos = 0;
  line = 1;
  col = 1;
  lastSigToken: SigTokenKind = "start";

  constructor(content: string, profile: LanguageProfile) {
    this.content = content;
    this.profile = profile;
  }

  emitCode(ch: string): void {
    this.codeChars.push(ch);
    this.advanceOne(ch);
  }

  emitMask(ch: string): void {
    this.codeChars.push(ch === "\n" ? "\n" : " ");
    this.advanceOne(ch);
  }

  private advanceOne(ch: string): void {
    this.pos += 1;
    if (ch === "\n") {
      this.line += 1;
      this.col = 1;
    } else {
      this.col += 1;
    }
  }

  maskSpan(endPos: number): string {
    const startPos = this.pos;
    while (this.pos < endPos) {
      this.emitMask(this.content.charAt(this.pos));
    }
    return this.content.slice(startPos, endPos);
  }

  isPrecededByIdent(): boolean {
    return this.pos > 0 && /[A-Za-z0-9_$]/.test(this.content.charAt(this.pos - 1));
  }
}

function findRegexLiteralEnd(content: string, start: number): number {
  let j = start + 1;
  let inCharClass = false;
  while (j < content.length) {
    const ch = content.charAt(j);
    if (ch === "\n" || ch === "\r") {
      return -1;
    }
    if (ch === "\\") {
      const next = content.charAt(j + 1);
      if (!next || next === "\n" || next === "\r") {
        return -1;
      }
      j += 2;
      continue;
    }
    if (ch === "[") {
      inCharClass = true;
      j += 1;
      continue;
    }
    if (ch === "]") {
      inCharClass = false;
      j += 1;
      continue;
    }
    if (ch === "/" && !inCharClass) {
      j += 1;
      while (j < content.length && /[a-zA-Z]/.test(content.charAt(j))) {
        j += 1;
      }
      return j;
    }
    j += 1;
  }
  return -1;
}

function consumeLineComment(cur: LexerCursor): void {
  const startLine = cur.line;
  const startCol = cur.col;
  let end = cur.pos;
  while (end < cur.content.length && cur.content.charAt(end) !== "\n") {
    end += 1;
  }
  const text = cur.maskSpan(end);
  cur.commentTokens.push({ line: startLine, col: startCol, endLine: startLine, text });
}

function consumeBlockComment(cur: LexerCursor): void {
  const startLine = cur.line;
  const startCol = cur.col;
  let end = cur.pos + 2;
  let depth = 1;

  while (end < cur.content.length && depth > 0) {
    const pair = cur.content.slice(end, end + 2);
    if (cur.profile.isRust && pair === "/*") {
      depth += 1;
      end += 2;
    } else if (pair === "*/") {
      depth -= 1;
      end += 2;
    } else {
      end += 1;
    }
  }

  const text = cur.maskSpan(end);
  const endLine = cur.line;
  cur.commentTokens.push({ line: startLine, col: startCol, endLine, text });

  if (text.startsWith("/**") && text !== "/**/") {
    for (let l = startLine; l <= endLine; l++) {
      cur.docCommentLines.add(l);
    }
  }
}

function consumeQuotedString(cur: LexerCursor, quote: string): void {
  const startLine = cur.line;
  const startCol = cur.col;
  let end = cur.pos + 1;

  while (end < cur.content.length) {
    const ch = cur.content.charAt(end);
    if (ch === "\\") {
      const next = cur.content.charAt(end + 1);
      if (next === "\n") {
        end += 2;
        continue;
      }
      end += next ? 2 : 1;
      continue;
    }
    if (ch === quote) {
      end += 1;
      break;
    }
    if (ch === "\n") {
      break;
    }
    end += 1;
  }

  const text = cur.maskSpan(end);
  cur.stringTokens.push({ line: startLine, col: startCol, endLine: cur.line, text });
  cur.lastSigToken = "value";
}

function consumePythonTripleString(cur: LexerCursor, delim: string, prefixLen: number): void {
  const startLine = cur.line;
  const startCol = cur.col;
  let end = cur.pos + prefixLen + 3;

  while (end < cur.content.length) {
    if (cur.content.charAt(end) === "\\") {
      end += end + 1 < cur.content.length ? 2 : 1;
      continue;
    }
    if (cur.content.slice(end, end + 3) === delim) {
      end += 3;
      break;
    }
    end += 1;
  }

  const text = cur.maskSpan(end);
  const endLine = cur.line;
  cur.stringTokens.push({ line: startLine, col: startCol, endLine, text });
  cur.lastSigToken = "value";
}

function consumeGoRawString(cur: LexerCursor): void {
  const startLine = cur.line;
  const startCol = cur.col;
  const closeIdx = cur.content.indexOf("`", cur.pos + 1);
  const end = closeIdx === -1 ? cur.content.length : closeIdx + 1;
  const text = cur.maskSpan(end);
  cur.stringTokens.push({ line: startLine, col: startCol, endLine: cur.line, text });
  cur.lastSigToken = "value";
}

function consumeRustRawString(cur: LexerCursor, prefixLen: number, hashes: number): void {
  const startLine = cur.line;
  const startCol = cur.col;
  const closer = `"${"#".repeat(hashes)}`;
  const closeIdx = cur.content.indexOf(closer, cur.pos + prefixLen);
  const end = closeIdx === -1 ? cur.content.length : closeIdx + closer.length;
  const text = cur.maskSpan(end);
  cur.stringTokens.push({ line: startLine, col: startCol, endLine: cur.line, text });
  cur.lastSigToken = "value";
}

function consumeCSharpVerbatimString(cur: LexerCursor, prefixLen: number): void {
  const startLine = cur.line;
  const startCol = cur.col;
  let end = cur.pos + prefixLen;

  while (end < cur.content.length) {
    if (cur.content.charAt(end) === '"') {
      if (cur.content.charAt(end + 1) === '"') {
        end += 2;
        continue;
      }
      end += 1;
      break;
    }
    end += 1;
  }

  const text = cur.maskSpan(end);
  cur.stringTokens.push({ line: startLine, col: startCol, endLine: cur.line, text });
  cur.lastSigToken = "value";
}

function stepTemplateFrame(cur: LexerCursor, frame: Extract<LexFrame, { kind: "template" }>): void {
  const ch = cur.content.charAt(cur.pos);
  if (ch === "\\") {
    frame.text += ch;
    cur.emitMask(ch);
    if (cur.pos < cur.content.length) {
      const next = cur.content.charAt(cur.pos);
      frame.text += next;
      cur.emitMask(next);
    }
    return;
  }

  if (ch === "`") {
    frame.text += ch;
    cur.emitMask(ch);
    cur.stringTokens.push({
      line: frame.startLine,
      col: frame.startCol,
      endLine: cur.line,
      text: frame.text,
    });
    cur.stack.pop();
    cur.lastSigToken = "value";
    return;
  }

  if (ch === "$" && cur.content.charAt(cur.pos + 1) === "{") {
    frame.text += "${";
    cur.emitMask("$");
    cur.emitMask("{");
    cur.stack.push({ kind: "template-expr", braceDepth: 0 });
    cur.lastSigToken = "start";
    return;
  }

  frame.text += ch;
  cur.emitMask(ch);
}

function tryConsumeSpecialLiteral(cur: LexerCursor, ch: string): boolean {
  const { profile, content, pos } = cur;

  if (profile.isPython && !cur.isPrecededByIdent()) {
    const triple = PY_PREFIX_TRIPLE_RE.exec(content.slice(pos, pos + 6));
    if (triple && triple[1]) {
      consumePythonTripleString(cur, triple[1], triple[0].length - 3);
      return true;
    }
  }

  if (profile.isGo && ch === "`") {
    consumeGoRawString(cur);
    return true;
  }

  if (profile.isRust && !cur.isPrecededByIdent() && (ch === "r" || ch === "b" || ch === "c")) {
    const rawMatch = RUST_RAW_STRING_START_RE.exec(content.slice(pos, pos + 24));
    if (rawMatch && rawMatch[1] !== undefined) {
      consumeRustRawString(cur, rawMatch[0].length, rawMatch[1].length);
      return true;
    }
  }

  if (profile.isRust && ch === "'") {
    const charMatch = RUST_CHAR_LITERAL_RE.exec(content.slice(pos, pos + 16));
    if (charMatch) {
      const startLine = cur.line;
      const startCol = cur.col;
      const text = cur.maskSpan(pos + charMatch[0].length);
      cur.stringTokens.push({ line: startLine, col: startCol, endLine: cur.line, text });
      cur.lastSigToken = "value";
      return true;
    }
    // Rust lifetime token ('a, 'static, '_): leave untouched in codeLines.
    cur.emitCode(ch);
    return true;
  }

  if (profile.isCSharp && !cur.isPrecededByIdent()) {
    const head3 = content.slice(pos, pos + 3);
    if (head3 === '$@"' || head3 === '@$"') {
      consumeCSharpVerbatimString(cur, 3);
      return true;
    }
    if (content.slice(pos, pos + 2) === '@"') {
      consumeCSharpVerbatimString(cur, 2);
      return true;
    }
  }

  if (profile.isJsTs && ch === "`") {
    const startLine = cur.line;
    const startCol = cur.col;
    cur.emitMask(ch);
    cur.stack.push({ kind: "template", startLine, startCol, text: "`" });
    return true;
  }

  if (profile.isJsTs && ch === "/" && cur.lastSigToken !== "value") {
    const next = content.charAt(pos + 1);
    if (next !== "/" && next !== "*") {
      const regexEnd = findRegexLiteralEnd(content, pos);
      if (regexEnd > pos) {
        cur.maskSpan(regexEnd);
        cur.lastSigToken = "value";
        return true;
      }
    }
  }

  return false;
}

function stepCodeFrame(cur: LexerCursor, top: Extract<LexFrame, { kind: "code" | "template-expr" }>): void {
  const { content, profile } = cur;
  const ch = content.charAt(cur.pos);
  const next = content.charAt(cur.pos + 1);

  if ((profile.commentStyle === "c-style" || profile.commentStyle === "both") && ch === "/") {
    if (next === "/") {
      consumeLineComment(cur);
      return;
    }
    if (next === "*") {
      consumeBlockComment(cur);
      return;
    }
  }

  if ((profile.commentStyle === "hash" || profile.commentStyle === "both") && ch === "#") {
    consumeLineComment(cur);
    return;
  }

  if (tryConsumeSpecialLiteral(cur, ch)) {
    return;
  }

  if (ch === '"' || ch === "'") {
    consumeQuotedString(cur, ch);
    return;
  }

  if (top.kind === "template-expr") {
    if (ch === "{") {
      top.braceDepth += 1;
      cur.emitCode(ch);
      cur.lastSigToken = "start";
      return;
    }
    if (ch === "}") {
      if (top.braceDepth > 0) {
        top.braceDepth -= 1;
        cur.emitCode(ch);
        cur.lastSigToken = "value";
      } else {
        cur.emitMask(ch);
        cur.stack.pop();
        const parent = cur.stack[cur.stack.length - 1];
        if (parent && parent.kind === "template") {
          parent.text += "}";
        }
      }
      return;
    }
  }

  if (/[A-Za-z_$]/.test(ch)) {
    const start = cur.pos;
    while (cur.pos < content.length && /[A-Za-z0-9_$]/.test(content.charAt(cur.pos))) {
      cur.emitCode(content.charAt(cur.pos));
    }
    const word = content.slice(start, cur.pos);
    cur.lastSigToken = VALUE_EXPECTING_KEYWORDS.has(word) ? "value-keyword" : "value";
    return;
  }

  if (/[0-9]/.test(ch)) {
    while (cur.pos < content.length && /[0-9a-zA-Z_.]/.test(content.charAt(cur.pos))) {
      cur.emitCode(content.charAt(cur.pos));
    }
    cur.lastSigToken = "value";
    return;
  }

  if ((ch === "+" && next === "+") || (ch === "-" && next === "-")) {
    cur.emitCode(ch);
    cur.emitCode(next);
    cur.lastSigToken = "value";
    return;
  }

  cur.emitCode(ch);
  if (ch === ")" || ch === "]") {
    cur.lastSigToken = "value";
  } else if (REGEX_PRECEDING_OPS.has(ch)) {
    cur.lastSigToken = "start";
  }
}

function classifyCommentLines(
  lines: readonly string[],
  codeLines: readonly string[],
  commentTokens: readonly TokenSpan[],
  stringTokens: readonly TokenSpan[],
  docCommentLines: Set<number>,
  isPython: boolean,
): Set<number> {
  if (isPython) {
    for (const tok of stringTokens) {
      if (!/^[rRbBuUfF]{0,2}(?:"""|''')/.test(tok.text)) {
        continue;
      }
      const startCode = codeLines[tok.line - 1] ?? "";
      const endCode = codeLines[tok.endLine - 1] ?? "";
      if (startCode.trim() === "" && endCode.trim() === "") {
        for (let l = tok.line; l <= tok.endLine; l++) {
          docCommentLines.add(l);
        }
      }
    }
  }

  for (const tok of commentTokens) {
    if (tok.line <= 20 && LICENSE_HEADER_RE.test(tok.text)) {
      for (let l = tok.line; l <= tok.endLine; l++) {
        docCommentLines.add(l);
      }
    }
  }

  const linesWithComments = new Set<number>();
  for (const tok of commentTokens) {
    for (let l = tok.line; l <= tok.endLine; l++) {
      linesWithComments.add(l);
    }
  }

  const linesWithStrings = new Set<number>();
  for (const tok of stringTokens) {
    for (let l = tok.line; l <= tok.endLine; l++) {
      linesWithStrings.add(l);
    }
  }

  const commentOnlyLines = new Set<number>();
  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const raw = lines[idx] ?? "";
    const code = codeLines[idx] ?? "";
    if (
      raw.trim() !== "" &&
      code.trim() === "" &&
      linesWithComments.has(lineNum) &&
      !linesWithStrings.has(lineNum) &&
      !docCommentLines.has(lineNum)
    ) {
      commentOnlyLines.add(lineNum);
    }
  }

  return commentOnlyLines;
}

export function lexFile(filePath: string, rawContent: string): LexedFile {
  const content = normalizeLineEndings(rawContent);
  const profile = getLanguageProfile(filePath);
  const cur = new LexerCursor(content, profile);

  while (cur.pos < content.length) {
    const top = cur.stack[cur.stack.length - 1];
    if (!top) {
      break;
    }
    if (top.kind === "template") {
      stepTemplateFrame(cur, top);
    } else {
      stepCodeFrame(cur, top);
    }
  }

  // Close any unterminated template literal cleanly so spans remain consistent.
  for (const frame of cur.stack) {
    if (frame.kind === "template") {
      cur.stringTokens.push({
        line: frame.startLine,
        col: frame.startCol,
        endLine: cur.line,
        text: frame.text,
      });
    }
  }

  const lines = content.length === 0 ? [] : content.split("\n");
  const codeText = cur.codeChars.join("");
  const codeLines = content.length === 0 ? [] : codeText.split("\n");
  const commentOnlyLines = classifyCommentLines(
    lines,
    codeLines,
    cur.commentTokens,
    cur.stringTokens,
    cur.docCommentLines,
    profile.isPython,
  );

  return {
    filePath,
    extension: profile.extension,
    syntaxFamily: profile.syntaxFamily,
    lines,
    codeLines,
    commentTokens: cur.commentTokens,
    stringTokens: cur.stringTokens,
    commentOnlyLines,
    docCommentLines: cur.docCommentLines,
  };
}
