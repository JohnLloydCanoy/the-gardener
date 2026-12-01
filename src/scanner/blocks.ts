import type {
  BodyLine,
  CatchBlock,
  DiffFile,
  FunctionBlock,
  ScannedFile,
  TokenSpan,
} from "../types.js";
import { lexFile, type LexedFile } from "./lexer.js";

const LOG_OR_RETHROW_RE =
  /\b(?:throw|raise)\b|\bconsole\.(?:error|warn|info|log|debug|trace)\s*\(|\b(?:logger|log|logging|winston|pino|bunyan|sentry|Sentry|bugsnag|rollbar|datadog|otel|tracer)\s*(?:\?\.|\.)\s*[A-Za-z_]\w*\s*\(|\b(?:captureException|captureMessage|reportError|logError|recordException|notifyError|print_exc|warnings\.warn|eprintln!|tracing::error!|log::error!|fmt\.Print|log\.Print|log\.Fatal)\b/;

const BARE_FALLBACK_RETURN_RE =
  /^return\s+(null|undefined|false|False|None|\[\s*\]|\{\s*\})\s*;?$/;
const EMPTY_STRING_RETURN_RE = /^return\s*;?$/;
const EMPTY_STRING_LITERALS = new Set(['""', "''", "``"]);

const CONTROL_KEYWORDS = new Set([
  "if",
  "else",
  "for",
  "while",
  "do",
  "switch",
  "catch",
  "try",
  "finally",
  "with",
  "match",
  "synchronized",
  "lock",
  "using",
  "return",
  "class",
  "struct",
  "enum",
  "interface",
  "namespace",
  "module",
  "impl",
  "trait",
]);

function detectBareFallbackReturn(
  bodyCodeLines: readonly BodyLine[],
  stringTokens: readonly TokenSpan[],
): string | null {
  if (bodyCodeLines.length !== 1) {
    return null;
  }
  const only = bodyCodeLines[0];
  if (!only) {
    return null;
  }

  const direct = BARE_FALLBACK_RETURN_RE.exec(only.text);
  if (direct && direct[1]) {
    return direct[1].replace(/\s+/g, "");
  }

  // Empty string literals are masked to spaces in codeLines, so inspect stringTokens.
  if (EMPTY_STRING_RETURN_RE.test(only.text)) {
    const lineStrings = stringTokens.filter((s) => s.line === only.line);
    if (lineStrings.length === 1 && lineStrings[0] && EMPTY_STRING_LITERALS.has(lineStrings[0].text)) {
      return '""';
    }
  }

  return null;
}

function collectCommentsInRange(
  commentTokens: readonly TokenSpan[],
  startLine: number,
  endLine: number,
  startCol?: number,
  endCol?: number,
): TokenSpan[] {
  return commentTokens.filter((c) => {
    if (c.line < startLine || c.line > endLine) {
      return false;
    }
    if (startCol !== undefined && c.line === startLine && c.col <= startCol) {
      return false;
    }
    if (endCol !== undefined && c.line === endLine && c.col >= endCol) {
      return false;
    }
    return true;
  });
}

function extractBodyCodeLines(
  codeLines: readonly string[],
  openLine: number,
  openCol: number,
  closeLine: number,
  closeCol: number,
): BodyLine[] {
  const body: BodyLine[] = [];
  for (let lineNum = openLine; lineNum <= closeLine; lineNum++) {
    let slice = codeLines[lineNum - 1] ?? "";
    if (lineNum === closeLine) {
      slice = slice.slice(0, closeCol - 1);
    }
    if (lineNum === openLine) {
      slice = slice.slice(openCol);
    }
    const trimmed = slice.trim();
    if (trimmed !== "" && trimmed !== ";") {
      body.push({ line: lineNum, text: trimmed });
    }
  }
  return body;
}

function parseCatchHeader(
  codeLines: readonly string[],
  openLine: number,
  openCol: number,
): { startLine: number; startCol: number } | null {
  const fromLine = Math.max(1, openLine - 2);
  let combined = "";
  const offsets: Array<{ line: number; start: number }> = [];

  for (let l = fromLine; l <= openLine; l++) {
    const raw = codeLines[l - 1] ?? "";
    const part = l === openLine ? raw.slice(0, openCol - 1) : raw;
    offsets.push({ line: l, start: combined.length });
    combined += part + "\n";
  }

  const trimmedEnd = combined.trimEnd();
  const tail = trimmedEnd.slice(
    Math.max(trimmedEnd.lastIndexOf("{"), trimmedEnd.lastIndexOf("}"), trimmedEnd.lastIndexOf(";")) + 1,
  );
  const match = /\bcatch\b(?:\s*\([^)]*\))?(?:\s+when\s*\([^)]*\))?\s*$/.exec(tail);
  if (!match) {
    return null;
  }

  const catchIdx = trimmedEnd.length - tail.length + match.index;
  for (let i = offsets.length - 1; i >= 0; i--) {
    const off = offsets[i];
    if (off && catchIdx >= off.start) {
      return { startLine: off.line, startCol: catchIdx - off.start + 1 };
    }
  }
  return { startLine: openLine, startCol: 1 };
}

function parseBraceFunctionHeader(
  codeLines: readonly string[],
  openLine: number,
  openCol: number,
): { startLine: number; name: string } | null {
  const fromLine = Math.max(1, openLine - 2);
  let combined = "";
  for (let l = fromLine; l <= openLine; l++) {
    const raw = codeLines[l - 1] ?? "";
    combined += (l === openLine ? raw.slice(0, openCol - 1) : raw) + "\n";
  }

  const trimmed = combined.trimEnd();
  const tail = trimmed
    .slice(Math.max(trimmed.lastIndexOf("{"), trimmed.lastIndexOf("}"), trimmed.lastIndexOf(";")) + 1)
    .trim();
  if (!tail) {
    return null;
  }

  const namedDecl =
    /(?:^|\s)(?:function\*?|func|fn)\s+(?:\([^)]*\)\s+)?([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\(/.exec(tail);
  if (namedDecl && namedDecl[1]) {
    return { startLine: openLine, name: namedDecl[1] };
  }

  const arrowVar = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>\s*$/.exec(tail);
  if (arrowVar && arrowVar[1]) {
    return { startLine: openLine, name: arrowVar[1] };
  }

  const methodMatch = /(?:^|\s)([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::[^{=]+)?$/.exec(tail);
  if (methodMatch && methodMatch[1] && !CONTROL_KEYWORDS.has(methodMatch[1])) {
    return { startLine: openLine, name: methodMatch[1] };
  }

  return null;
}

interface BraceFrame {
  kind: "catch" | "function" | "other";
  openLine: number;
  openCol: number;
  headerLine: number;
  headerCol: number;
  name?: string;
  enclosingFunctionName?: string;
}

function extractBraceBlocks(lexed: LexedFile): {
  catchBlocks: CatchBlock[];
  functionBlocks: FunctionBlock[];
  braceDesynced: boolean;
} {
  const stack: BraceFrame[] = [];
  const catchBlocks: CatchBlock[] = [];
  const functionBlocks: FunctionBlock[] = [];
  let braceDesynced = false;

  for (let idx = 0; idx < lexed.codeLines.length; idx++) {
    const lineNum = idx + 1;
    const codeLine = lexed.codeLines[idx] ?? "";

    for (let colIdx = 0; colIdx < codeLine.length; colIdx++) {
      const ch = codeLine.charAt(colIdx);
      const colNum = colIdx + 1;

      if (ch === "{") {
        const catchHdr = parseCatchHeader(lexed.codeLines, lineNum, colNum);
        if (catchHdr) {
          const activeFn = [...stack].reverse().find((f) => f.kind === "function");
          stack.push({
            kind: "catch",
            openLine: lineNum,
            openCol: colNum,
            headerLine: catchHdr.startLine,
            headerCol: catchHdr.startCol,
            ...(activeFn?.name !== undefined ? { enclosingFunctionName: activeFn.name } : {}),
          });
          continue;
        }

        const fnHdr = parseBraceFunctionHeader(lexed.codeLines, lineNum, colNum);
        if (fnHdr) {
          stack.push({
            kind: "function",
            openLine: lineNum,
            openCol: colNum,
            headerLine: fnHdr.startLine,
            headerCol: colNum,
            name: fnHdr.name,
          });
          continue;
        }

        stack.push({
          kind: "other",
          openLine: lineNum,
          openCol: colNum,
          headerLine: lineNum,
          headerCol: colNum,
        });
      } else if (ch === "}") {
        const frame = stack.pop();
        if (!frame) {
          braceDesynced = true;
          continue;
        }

        if (frame.kind === "catch") {
          const bodyCodeLines = extractBodyCodeLines(
            lexed.codeLines,
            frame.openLine,
            frame.openCol,
            lineNum,
            colNum,
          );
          const bodyComments = collectCommentsInRange(
            lexed.commentTokens,
            frame.openLine,
            lineNum,
            frame.openCol,
            colNum,
          );
          const hasLogOrRethrow = bodyCodeLines.some((b) => LOG_OR_RETHROW_RE.test(b.text));
          const bareFallbackReturn = hasLogOrRethrow
            ? null
            : detectBareFallbackReturn(bodyCodeLines, lexed.stringTokens);

          catchBlocks.push({
            startLine: frame.headerLine,
            startCol: frame.headerCol,
            bodyStartLine: frame.openLine,
            endLine: lineNum,
            bodyCodeLines,
            bodyComments,
            hasLogOrRethrow,
            bareFallbackReturn,
            ...(frame.enclosingFunctionName !== undefined
              ? { enclosingFunctionName: frame.enclosingFunctionName }
              : {}),
          });
        } else if (frame.kind === "function") {
          const bodyCodeLines = extractBodyCodeLines(
            lexed.codeLines,
            frame.openLine,
            frame.openCol,
            lineNum,
            colNum,
          );
          const bodyComments = collectCommentsInRange(
            lexed.commentTokens,
            frame.openLine,
            lineNum,
            frame.openCol,
            colNum,
          );
          functionBlocks.push({
            startLine: frame.headerLine,
            bodyStartLine: frame.openLine,
            endLine: lineNum,
            name: frame.name ?? "<anonymous>",
            bodyCodeLines,
            bodyComments,
            isAbstractOrProtocol: false,
          });
        }
      }
    }
  }

  if (stack.length !== 0) {
    braceDesynced = true;
  }

  return { catchBlocks, functionBlocks, braceDesynced };
}

function getIndentWidth(line: string): number {
  let width = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i);
    if (ch === " ") {
      width += 1;
    } else if (ch === "\t") {
      width += 4;
    } else {
      break;
    }
  }
  return width;
}

function findPythonHeaderEndLine(codeLines: readonly string[], startIdx: number): number {
  let depth = 0;
  for (let i = startIdx; i < codeLines.length; i++) {
    const line = codeLines[i] ?? "";
    for (let j = 0; j < line.length; j++) {
      const ch = line.charAt(j);
      if (ch === "(" || ch === "[" || ch === "{") {
        depth += 1;
      } else if (ch === ")" || ch === "]" || ch === "}") {
        depth = Math.max(0, depth - 1);
      } else if (ch === ":" && depth === 0) {
        return i;
      }
    }
  }
  return startIdx;
}

function findPythonBlockEnd(codeLines: readonly string[], headerEndIdx: number, baseIndent: number): number {
  let endLine = headerEndIdx + 1;
  for (let i = headerEndIdx + 1; i < codeLines.length; i++) {
    const line = codeLines[i] ?? "";
    if (line.trim() === "") {
      continue;
    }
    if (getIndentWidth(line) <= baseIndent) {
      break;
    }
    endLine = i + 1;
  }
  return endLine;
}

function isPythonNoOpLine(trimmed: string): boolean {
  return trimmed === "" || trimmed === "pass" || trimmed === "...";
}

function extractPythonBlocks(lexed: LexedFile): {
  catchBlocks: CatchBlock[];
  functionBlocks: FunctionBlock[];
} {
  const catchBlocks: CatchBlock[] = [];
  const functionBlocks: FunctionBlock[] = [];
  const scopes: Array<{ kind: "class" | "def"; indent: number; name: string; isAbstractClass: boolean }> = [];
  let pendingAbstractDecorator = false;

  for (let i = 0; i < lexed.codeLines.length; i++) {
    const line = lexed.codeLines[i] ?? "";
    const trimmed = line.trim();
    if (trimmed === "") {
      continue;
    }

    const indent = getIndentWidth(line);
    while (scopes.length > 0 && (scopes[scopes.length - 1]?.indent ?? -1) >= indent) {
      scopes.pop();
    }

    if (trimmed.startsWith("@")) {
      if (/@(?:abc\.)?abstractmethod\b/.test(trimmed)) {
        pendingAbstractDecorator = true;
      }
      continue;
    }

    const classMatch = /^class\s+([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*:/.exec(trimmed);
    if (classMatch && classMatch[1]) {
      const bases = classMatch[2] ?? "";
      const isAbstractClass = /\b(?:ABC|ABCMeta|Protocol)\b/.test(bases);
      scopes.push({ kind: "class", indent, name: classMatch[1], isAbstractClass });
      pendingAbstractDecorator = false;
      continue;
    }

    const defMatch = /^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/.exec(trimmed);
    if (defMatch && defMatch[1]) {
      const headerEndIdx = findPythonHeaderEndLine(lexed.codeLines, i);
      const endLine = findPythonBlockEnd(lexed.lines, headerEndIdx, indent);
      const enclosingClass = [...scopes].reverse().find((s) => s.kind === "class");
      const isAbstractOrProtocol = pendingAbstractDecorator || Boolean(enclosingClass?.isAbstractClass);
      pendingAbstractDecorator = false;

      const bodyCodeLines: BodyLine[] = [];
      const headerLineText = lexed.codeLines[headerEndIdx] ?? "";
      const colonIdx = headerLineText.lastIndexOf(":");
      const inlineSuite = colonIdx !== -1 ? headerLineText.slice(colonIdx + 1).trim() : "";
      if (!isPythonNoOpLine(inlineSuite)) {
        bodyCodeLines.push({ line: headerEndIdx + 1, text: inlineSuite });
      }
      for (let l = headerEndIdx + 2; l <= endLine; l++) {
        const t = (lexed.codeLines[l - 1] ?? "").trim();
        if (!isPythonNoOpLine(t)) {
          bodyCodeLines.push({ line: l, text: t });
        }
      }

      const bodyComments = collectCommentsInRange(lexed.commentTokens, i + 1, endLine);
      functionBlocks.push({
        startLine: i + 1,
        bodyStartLine: headerEndIdx + 1,
        endLine,
        name: defMatch[1],
        bodyCodeLines,
        bodyComments,
        isAbstractOrProtocol,
      });
      scopes.push({ kind: "def", indent, name: defMatch[1], isAbstractClass: false });
      i = headerEndIdx;
      continue;
    }

    pendingAbstractDecorator = false;

    if (/^except(?:\s+|\s*:)/.test(trimmed)) {
      const headerEndIdx = findPythonHeaderEndLine(lexed.codeLines, i);
      const endLine = findPythonBlockEnd(lexed.lines, headerEndIdx, indent);
      const headerLineText = lexed.codeLines[headerEndIdx] ?? "";
      const colonIdx = headerLineText.lastIndexOf(":");
      const inlineSuite = colonIdx !== -1 ? headerLineText.slice(colonIdx + 1).trim() : "";

      const bodyCodeLines: BodyLine[] = [];
      if (!isPythonNoOpLine(inlineSuite)) {
        bodyCodeLines.push({ line: headerEndIdx + 1, text: inlineSuite });
      }
      for (let l = headerEndIdx + 2; l <= endLine; l++) {
        const t = (lexed.codeLines[l - 1] ?? "").trim();
        if (!isPythonNoOpLine(t)) {
          bodyCodeLines.push({ line: l, text: t });
        }
      }

      const bodyComments = collectCommentsInRange(lexed.commentTokens, i + 1, endLine);
      const hasLogOrRethrow = bodyCodeLines.some((b) => LOG_OR_RETHROW_RE.test(b.text));
      const bareFallbackReturn = hasLogOrRethrow
        ? null
        : detectBareFallbackReturn(bodyCodeLines, lexed.stringTokens);
      const activeDef = [...scopes].reverse().find((s) => s.kind === "def");

      catchBlocks.push({
        startLine: i + 1,
        startCol: line.indexOf("except") + 1,
        bodyStartLine: headerEndIdx + 1,
        endLine,
        bodyCodeLines,
        bodyComments,
        hasLogOrRethrow,
        bareFallbackReturn,
        ...(activeDef?.name !== undefined ? { enclosingFunctionName: activeDef.name } : {}),
      });
      i = headerEndIdx;
    }
  }

  return { catchBlocks, functionBlocks };
}

export function scanContent(filePath: string, content: string): ScannedFile {
  const lexed = lexFile(filePath, content);

  if (lexed.syntaxFamily === "brace") {
    const { catchBlocks, functionBlocks, braceDesynced } = extractBraceBlocks(lexed);
    return { ...lexed, braceDesynced, catchBlocks, functionBlocks };
  }

  if (lexed.syntaxFamily === "python") {
    const { catchBlocks, functionBlocks } = extractPythonBlocks(lexed);
    return { ...lexed, braceDesynced: false, catchBlocks, functionBlocks };
  }

  return { ...lexed, braceDesynced: false, catchBlocks: [], functionBlocks: [] };
}

export function scanFile(diffFile: DiffFile): ScannedFile {
  return scanContent(diffFile.filePath, diffFile.content);
}
