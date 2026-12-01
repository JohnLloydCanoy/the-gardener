import { isTestFile } from "../git/filter.js";
import type { DiffFile, EngineOptions, Finding, ScannedFile, TokenSpan } from "../types.js";
import { doesSpanIntersect, isLineChanged } from "./index.js";
import { isGardenerDirectiveComment } from "./suppressions.js";

const TS_EXTS = new Set([".ts", ".tsx"]);
const JSTS_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const PY_EXTS = new Set([".py", ".pyi"]);

const TS_IGNORE_RE = /@ts-ignore\b/;
const TS_EXPECT_ERROR_RE = /@ts-expect-error\b([^\r\n]*)/;
const ESLINT_DISABLE_RE = /\beslint-disable(?:-next-line|-line)?\b/;
const PY_TYPE_IGNORE_RE = /#\s*type:\s*ignore\b([^\r\n]*)/;
const PY_NOQA_RE = /#\s*noqa\b([^\r\n]*)/;

const AS_ANY_RE = /\bas\s+any\b/;
const JS_SKIPPED_TEST_RE = /\b(?:(?:it|test|describe|suite|context)\.skip|xit|xtest|xdescribe)\s*\(/;
const PY_SKIPPED_TEST_RE = /@(?:pytest\.mark\.skip(?!if\b)|unittest\.skip(?!If\b|Unless\b))\b/;

const THROW_ERROR_RE = /\bthrow\s+new\s+\w*Error\s*\(/;
const PLACEHOLDER_MSG_RE = /^\s*(?:todo\b|not\s+implemented\b|unimplemented\b|implement\s+me\b)/i;
const PY_NOT_IMPL_RE = /\braise\s+NotImplementedError\b/;
const TODO_COMMENT_RE = /\bTODO\b/i;

function unquoteStringLiteral(raw: string): string {
  const trimmed = raw.replace(/^[rRbBuUfFc@]+/, "");
  if (
    (trimmed.startsWith('"""') && trimmed.endsWith('"""')) ||
    (trimmed.startsWith("'''") && trimmed.endsWith("'''"))
  ) {
    return trimmed.slice(3, -3);
  }
  if (trimmed.length >= 2) {
    const first = trimmed.charAt(0);
    const last = trimmed.charAt(trimmed.length - 1);
    if ((first === '"' || first === "'" || first === "`") && first === last) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

function locateMatchInSpan(span: TokenSpan, index: number): { line: number; col: number } {
  let line = span.line;
  let lastNewline = -1;
  for (let i = 0; i < index; i++) {
    if (span.text.charAt(i) === "\n") {
      line += 1;
      lastNewline = i;
    }
  }
  const col = lastNewline === -1 ? span.col + index : index - lastNewline;
  return { line, col };
}

function checkCommentSafetySuppressions(
  comment: TokenSpan,
  changedRanges: readonly DiffFile["changedRanges"][number][],
  filePath: string,
  findings: Finding[],
): void {
  if (isGardenerDirectiveComment(comment.text)) {
    return;
  }

  const pushIfChanged = (index: number, message: string): void => {
    const loc = locateMatchInSpan(comment, index);
    if (isLineChanged(loc.line, changedRanges)) {
      findings.push({
        ruleId: "anti-cheating/safety-suppression",
        severity: "error",
        filePath,
        line: loc.line,
        col: loc.col,
        message,
      });
    }
  };

  const tsIgnore = TS_IGNORE_RE.exec(comment.text);
  if (tsIgnore) {
    pushIfChanged(tsIgnore.index, "Newly added `@ts-ignore` bypasses type safety");
    return;
  }

  const tsExpect = TS_EXPECT_ERROR_RE.exec(comment.text);
  if (tsExpect) {
    const trailing = (tsExpect[1] ?? "").replace(/\*\/\s*$/, "").replace(/^[\s:\-–—]+/, "").trim();
    if (trailing.length < 3) {
      pushIfChanged(tsExpect.index, "Bare `@ts-expect-error` without an explanation comment");
    }
    return;
  }

  const eslint = ESLINT_DISABLE_RE.exec(comment.text);
  if (eslint) {
    pushIfChanged(eslint.index, `Newly added \`${eslint[0]}\` bypasses lint checks`);
    return;
  }

  const pyIgnore = PY_TYPE_IGNORE_RE.exec(comment.text);
  if (pyIgnore) {
    const rest = (pyIgnore[1] ?? "").trim();
    const hasCode = /^\[[^\]]+\]/.test(rest);
    const hasReason = /^(?:#|--|-|:)\s*\S{3,}/.test(rest) || /^[^\s[#]{3,}/.test(rest);
    if (!hasCode && !hasReason) {
      pushIfChanged(pyIgnore.index, "Bare `# type: ignore` without a specific error code or explanation");
    }
    return;
  }

  const noqa = PY_NOQA_RE.exec(comment.text);
  if (noqa) {
    const rest = (noqa[1] ?? "").trim();
    if (!/^:\s*[A-Za-z0-9]/.test(rest)) {
      pushIfChanged(noqa.index, "Bare `# noqa` bypasses lint checks without specifying a rule code");
    }
  }
}

function isInsideAbstractPythonFunction(scanned: ScannedFile, lineNum: number): boolean {
  let innermost = null;
  for (const fn of scanned.functionBlocks) {
    if (lineNum >= fn.startLine && lineNum <= fn.endLine) {
      if (!innermost || fn.startLine >= innermost.startLine) {
        innermost = fn;
      }
    }
  }
  return Boolean(innermost?.isAbstractOrProtocol);
}

export function checkAntiCheating(
  scanned: ScannedFile,
  diffFile: DiffFile,
  _options: EngineOptions,
): Finding[] {
  const findings: Finding[] = [];
  const isTs = TS_EXTS.has(scanned.extension);
  const isJsTs = JSTS_EXTS.has(scanned.extension);
  const isPy = PY_EXTS.has(scanned.extension);
  const skipUnsafeCast = !isTs || isTestFile(diffFile.filePath);

  for (const comment of scanned.commentTokens) {
    if (doesSpanIntersect(comment.line, comment.endLine, diffFile.changedRanges)) {
      checkCommentSafetySuppressions(comment, diffFile.changedRanges, diffFile.filePath, findings);
    }
  }

  for (const range of diffFile.changedRanges) {
    for (let lineNum = range.start; lineNum <= range.end; lineNum++) {
      const code = scanned.codeLines[lineNum - 1];
      if (!code) {
        continue;
      }

      if (!skipUnsafeCast) {
        const cast = AS_ANY_RE.exec(code);
        if (cast) {
          findings.push({
            ruleId: "anti-cheating/unsafe-type-cast",
            severity: "warn",
            filePath: diffFile.filePath,
            line: lineNum,
            col: cast.index + 1,
            message: "Newly added `as any` weakens type safety in production code",
          });
        }
      }

      if (isJsTs) {
        const skip = JS_SKIPPED_TEST_RE.exec(code);
        if (skip) {
          findings.push({
            ruleId: "anti-cheating/skipped-test",
            severity: "error",
            filePath: diffFile.filePath,
            line: lineNum,
            col: skip.index + 1,
            message: `Skipped test \`${skip[0].replace(/\($/, "")}\` introduced in diff`,
          });
        }
      } else if (isPy) {
        const skip = PY_SKIPPED_TEST_RE.exec(code);
        if (skip) {
          findings.push({
            ruleId: "anti-cheating/skipped-test",
            severity: "error",
            filePath: diffFile.filePath,
            line: lineNum,
            col: skip.index + 1,
            message: `Skipped test decorator \`${skip[0]}\` introduced in diff`,
          });
        }
      }

      const throwErr = THROW_ERROR_RE.exec(code);
      if (throwErr) {
        const lineStrings = scanned.stringTokens.filter((s) => s.line === lineNum);
        const placeholder = lineStrings.find((s) => PLACEHOLDER_MSG_RE.test(unquoteStringLiteral(s.text)));
        if (placeholder) {
          findings.push({
            ruleId: "anti-cheating/unimplemented-stub",
            severity: "error",
            filePath: diffFile.filePath,
            line: lineNum,
            col: throwErr.index + 1,
            message: "Placeholder unimplemented error stub introduced in diff",
          });
        }
      }

      if (isPy) {
        const notImpl = PY_NOT_IMPL_RE.exec(code);
        if (notImpl && !isInsideAbstractPythonFunction(scanned, lineNum)) {
          findings.push({
            ruleId: "anti-cheating/unimplemented-stub",
            severity: "error",
            filePath: diffFile.filePath,
            line: lineNum,
            col: notImpl.index + 1,
            message: "Unimplemented `raise NotImplementedError` outside an abstract class or Protocol",
          });
        }
      }
    }
  }

  if (!(scanned.syntaxFamily === "brace" && scanned.braceDesynced)) {
    for (const fn of scanned.functionBlocks) {
      if (fn.isAbstractOrProtocol || fn.bodyCodeLines.length > 0) {
        continue;
      }
      if (!doesSpanIntersect(fn.startLine, fn.endLine, diffFile.changedRanges)) {
        continue;
      }
      const todoComment = fn.bodyComments.find(
        (c) => TODO_COMMENT_RE.test(c.text) && isLineChanged(c.line, diffFile.changedRanges),
      );
      if (todoComment) {
        findings.push({
          ruleId: "anti-cheating/unimplemented-stub",
          severity: "error",
          filePath: diffFile.filePath,
          line: todoComment.line,
          col: todoComment.col,
          message: `Empty function \`${fn.name}\` contains only a TODO stub`,
        });
      }
    }
  }

  return findings;
}
