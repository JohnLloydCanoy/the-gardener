import type { DiffFile, EngineOptions, Finding, LineRange, ScannedFile } from "../types.js";
import { checkAntiCheating } from "./anti-cheating.js";
import { checkDiffBloat } from "./diff-bloat.js";
import { checkSilentErrors } from "./silent-errors.js";
import { isFindingSuppressed, parseFileSuppressions } from "./suppressions.js";

export function isLineChanged(line: number, ranges: readonly LineRange[]): boolean {
  for (const r of ranges) {
    if (line >= r.start && line <= r.end) {
      return true;
    }
  }
  return false;
}

export function doesSpanIntersect(
  startLine: number,
  endLine: number,
  ranges: readonly LineRange[],
): boolean {
  for (const r of ranges) {
    if (startLine <= r.end && endLine >= r.start) {
      return true;
    }
  }
  return false;
}

export function runRules(
  scanned: ScannedFile,
  diffFile: DiffFile,
  options: EngineOptions,
): Finding[] {
  const suppressions = parseFileSuppressions(scanned);
  if (suppressions.ignoreAllFile) {
    return [];
  }

  const rawFindings: Finding[] = [
    ...checkSilentErrors(scanned, diffFile, options),
    ...checkDiffBloat(scanned, diffFile, options),
    ...checkAntiCheating(scanned, diffFile, options),
  ];

  const filtered: Finding[] = [];
  for (const finding of rawFindings) {
    const configured = options.rules[finding.ruleId];
    if (configured === "off") {
      continue;
    }
    const resolved: Finding =
      configured === finding.severity ? finding : { ...finding, severity: configured };
    if (isFindingSuppressed(suppressions, resolved) || options.isSuppressed?.(scanned, resolved)) {
      continue;
    }
    filtered.push(resolved);
  }

  filtered.sort(
    (a, b) =>
      (a.filePath < b.filePath ? -1 : a.filePath > b.filePath ? 1 : 0) ||
      a.line - b.line ||
      a.col - b.col ||
      (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0),
  );

  return filtered;
}
