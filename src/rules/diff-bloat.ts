import { isCliOrScriptFile, isDocOrMarkdownFile, isTestFile } from "../git/filter.js";
import type { DiffFile, EngineOptions, Finding, ScannedFile } from "../types.js";

const JSTS_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const PY_EXTS = new Set([".py", ".pyi"]);

const JS_DEBUGGER_RE = /\bdebugger\b/;
const PY_DEBUGGER_RE = /\b(?:breakpoint|pdb\.set_trace|ipdb\.set_trace)\s*\(/;
const JS_DEBUG_LOG_RE = /\bconsole\.(?:log|debug)\s*\(/;
const PY_PRINT_RE = /(?<![.\w])print\s*\(/;

export function checkDiffBloat(
  scanned: ScannedFile,
  diffFile: DiffFile,
  options: EngineOptions,
): Finding[] {
  const findings: Finding[] = [];
  const isJsTs = JSTS_EXTS.has(scanned.extension);
  const isPy = PY_EXTS.has(scanned.extension);
  const skipDebugLog = isTestFile(diffFile.filePath) || isCliOrScriptFile(diffFile.filePath);

  for (const range of diffFile.changedRanges) {
    for (let lineNum = range.start; lineNum <= range.end; lineNum++) {
      const code = scanned.codeLines[lineNum - 1];
      if (!code) {
        continue;
      }

      if (isJsTs) {
        const dbg = JS_DEBUGGER_RE.exec(code);
        if (dbg) {
          findings.push({
            ruleId: "diff-bloat/stray-debugger",
            severity: "error",
            filePath: diffFile.filePath,
            line: lineNum,
            col: dbg.index + 1,
            message: "Stray `debugger` statement in changed lines",
          });
        }
        if (!skipDebugLog) {
          const log = JS_DEBUG_LOG_RE.exec(code);
          if (log) {
            findings.push({
              ruleId: "diff-bloat/stray-debug-log",
              severity: "warn",
              filePath: diffFile.filePath,
              line: lineNum,
              col: log.index + 1,
              message: `Stray \`${log[0].replace(/\($/, "")}\` in changed lines`,
            });
          }
        }
      } else if (isPy) {
        const dbg = PY_DEBUGGER_RE.exec(code);
        if (dbg) {
          findings.push({
            ruleId: "diff-bloat/stray-debugger",
            severity: "error",
            filePath: diffFile.filePath,
            line: lineNum,
            col: dbg.index + 1,
            message: `Stray \`${dbg[0].replace(/\($/, "()")}\` breakpoint in changed lines`,
          });
        }
        if (!skipDebugLog) {
          const pr = PY_PRINT_RE.exec(code);
          if (pr) {
            findings.push({
              ruleId: "diff-bloat/stray-debug-log",
              severity: "warn",
              filePath: diffFile.filePath,
              line: lineNum,
              col: pr.index + 1,
              message: "Stray `print()` debug call in changed lines",
            });
          }
        }
      }
    }

    if (!isDocOrMarkdownFile(diffFile.filePath)) {
      const hunkLines = range.end - range.start + 1;
      if (hunkLines >= options.limits.minCommentChurnLines) {
        let inlineComments = 0;
        for (let lineNum = range.start; lineNum <= range.end; lineNum++) {
          if (scanned.commentOnlyLines.has(lineNum)) {
            inlineComments += 1;
          }
        }
        const ratio = inlineComments / hunkLines;
        if (ratio > options.limits.maxCommentRatio) {
          findings.push({
            ruleId: "diff-bloat/excessive-comment-churn",
            severity: "warn",
            filePath: diffFile.filePath,
            line: range.start,
            col: 1,
            message: `Excessive inline comment churn (${inlineComments}/${hunkLines} added lines, ${Math.round(ratio * 100)}%)`,
          });
        }
      }
    }
  }

  return findings;
}
