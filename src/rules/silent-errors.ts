import type { CatchBlock, DiffFile, EngineOptions, Finding, ScannedFile } from "../types.js";
import { doesSpanIntersect } from "./index.js";

const INTENTIONAL_CATCH_RE = /\b(?:intentional|expected)\b/i;
const SAFE_HELPER_NAME_RE = /^(?:tryParse|try_parse|safe|isValid|is_valid)/i;

function hasEmptyCatchExemption(cb: CatchBlock, options: EngineOptions): boolean {
  if (options.allowCommentedCatch && cb.bodyComments.length > 0) {
    return true;
  }

  return cb.bodyComments.some((c) => INTENTIONAL_CATCH_RE.test(c.text));
}

export function checkSilentErrors(
  scanned: ScannedFile,
  diffFile: DiffFile,
  options: EngineOptions,
): Finding[] {
  if (scanned.syntaxFamily === "brace" && scanned.braceDesynced) {
    return [];
  }

  const findings: Finding[] = [];

  for (const cb of scanned.catchBlocks) {
    if (!doesSpanIntersect(cb.startLine, cb.endLine, diffFile.changedRanges)) {
      continue;
    }

    if (cb.bodyCodeLines.length === 0) {
      if (!hasEmptyCatchExemption(cb, options)) {
        findings.push({
          ruleId: "silent-errors/empty-catch",
          severity: "error",
          filePath: diffFile.filePath,
          line: cb.startLine,
          col: cb.startCol,
          message: "Empty catch block swallows errors silently",
        });
      }
      continue;
    }

    if (cb.bareFallbackReturn !== null && !cb.hasLogOrRethrow) {
      if (cb.enclosingFunctionName && SAFE_HELPER_NAME_RE.test(cb.enclosingFunctionName)) {
        continue;
      }
      findings.push({
        ruleId: "silent-errors/swallowed-error",
        severity: "warn",
        filePath: diffFile.filePath,
        line: cb.startLine,
        col: cb.startCol,
        message: `Catch block silently returns \`${cb.bareFallbackReturn}\` without logging or rethrowing`,
      });
    }
  }

  return findings;
}
