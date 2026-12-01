import { ALL_RULE_IDS, type Finding, type RuleId, type ScannedFile } from "../types.js";

const MAX_FILE_DIRECTIVE_LINE = 10;
const KNOWN_RULE_IDS: ReadonlySet<string> = new Set(ALL_RULE_IDS);
const FILE_DIRECTIVE_RE = /^gardener-ignore-file(?:\s+(.*))?$/i;
const NEXT_LINE_DIRECTIVE_RE = /^gardener-ignore-next-line(?:\s+(.*))?$/i;

export interface FileSuppressions {
  ignoreAllFile: boolean;
  fileIgnoredRules: Set<RuleId>;
  lineIgnoredRules: Map<number, Set<RuleId>>;
}

interface PendingNextLineDirective {
  startLine: number;
  endLine: number;
  isCommentOnly: boolean;
  rules: RuleId[];
}

function extractDirectiveLines(commentText: string): string[] {
  const trimmed = commentText.trim();
  if (trimmed.startsWith("//")) {
    return [trimmed.slice(2).trim()];
  }
  if (trimmed.startsWith("#")) {
    return [trimmed.slice(1).trim()];
  }
  if (trimmed.startsWith("/*")) {
    const inner = trimmed.endsWith("*/") ? trimmed.slice(2, -2) : trimmed.slice(2);
    return inner
      .split("\n")
      .map((line) => line.replace(/^\s*\*\s?/, "").trim())
      .filter((line) => line.length > 0);
  }
  return [trimmed];
}

export function isGardenerDirectiveComment(commentText: string): boolean {
  return extractDirectiveLines(commentText).some(
    (line) => FILE_DIRECTIVE_RE.test(line) || NEXT_LINE_DIRECTIVE_RE.test(line),
  );
}

function stripReason(raw: string): string {
  const idx = raw.indexOf("--");
  return (idx === -1 ? raw : raw.slice(0, idx)).trim();
}

function parseRuleIds(raw: string): RuleId[] {
  const beforeReason = stripReason(raw);
  if (beforeReason.length === 0) {
    return [];
  }
  const matched: RuleId[] = [];
  for (const token of beforeReason.split(/[\s,]+/)) {
    const normalized = token.trim().toLowerCase();
    if (normalized.length > 0 && KNOWN_RULE_IDS.has(normalized)) {
      matched.push(normalized as RuleId);
    }
  }
  return matched;
}

function isCommentOnlySpan(scanned: ScannedFile, startLine: number, endLine: number): boolean {
  for (let lineNum = startLine; lineNum <= endLine; lineNum++) {
    if ((scanned.codeLines[lineNum - 1] ?? "").trim().length > 0) {
      return false;
    }
  }
  return true;
}

function applyNextLineDirectives(
  directives: readonly PendingNextLineDirective[],
  lineIgnoredRules: Map<number, Set<RuleId>>,
): void {
  const stackableEnds = new Map<number, number>();
  for (const d of directives) {
    if (d.isCommentOnly) {
      const existing = stackableEnds.get(d.startLine);
      if (existing === undefined || d.endLine > existing) {
        stackableEnds.set(d.startLine, d.endLine);
      }
    }
  }

  for (const d of directives) {
    let targetLine = d.endLine + 1;
    while (stackableEnds.has(targetLine)) {
      const nextEnd = stackableEnds.get(targetLine);
      if (nextEnd === undefined || nextEnd < targetLine) {
        break;
      }
      targetLine = nextEnd + 1;
    }
    let set = lineIgnoredRules.get(targetLine);
    if (!set) {
      set = new Set<RuleId>();
      lineIgnoredRules.set(targetLine, set);
    }
    for (const ruleId of d.rules) {
      set.add(ruleId);
    }
  }
}

export function parseFileSuppressions(scanned: ScannedFile): FileSuppressions {
  let ignoreAllFile = false;
  const fileIgnoredRules = new Set<RuleId>();
  const lineIgnoredRules = new Map<number, Set<RuleId>>();
  const pendingNextLine: PendingNextLineDirective[] = [];

  for (const comment of scanned.commentTokens) {
    const directiveLines = extractDirectiveLines(comment.text);
    const commentNextLineRules: RuleId[] = [];

    for (const line of directiveLines) {
      const fileMatch = FILE_DIRECTIVE_RE.exec(line);
      if (fileMatch && comment.line <= MAX_FILE_DIRECTIVE_LINE) {
        const beforeReason = stripReason(fileMatch[1] ?? "");
        if (beforeReason.length === 0) {
          ignoreAllFile = true;
        } else {
          for (const ruleId of parseRuleIds(beforeReason)) {
            fileIgnoredRules.add(ruleId);
          }
        }
        continue;
      }

      const nextLineMatch = NEXT_LINE_DIRECTIVE_RE.exec(line);
      if (nextLineMatch) {
        for (const ruleId of parseRuleIds(nextLineMatch[1] ?? "")) {
          commentNextLineRules.push(ruleId);
        }
      }
    }

    if (commentNextLineRules.length > 0) {
      pendingNextLine.push({
        startLine: comment.line,
        endLine: comment.endLine,
        isCommentOnly: isCommentOnlySpan(scanned, comment.line, comment.endLine),
        rules: commentNextLineRules,
      });
    }
  }

  applyNextLineDirectives(pendingNextLine, lineIgnoredRules);
  return { ignoreAllFile, fileIgnoredRules, lineIgnoredRules };
}

export function isFindingSuppressed(suppressions: FileSuppressions, finding: Finding): boolean {
  if (suppressions.ignoreAllFile || suppressions.fileIgnoredRules.has(finding.ruleId)) {
    return true;
  }
  const lineRules = suppressions.lineIgnoredRules.get(finding.line);
  return lineRules !== undefined && lineRules.has(finding.ruleId);
}

export function isSuppressed(scanned: ScannedFile, finding: Finding): boolean {
  return isFindingSuppressed(parseFileSuppressions(scanned), finding);
}
