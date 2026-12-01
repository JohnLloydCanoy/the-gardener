import type { LineRange } from "../types.js";
import { normalizeLineEndings, normalizePosixPath } from "./filter.js";

export interface ParsedDiffEntry {
  filePath: string;
  status: "modified" | "added" | "renamed";
  changedRanges: LineRange[];
  addedLineCount: number;
  isBinary: boolean;
  isDeleted: boolean;
}

const HUNK_HEADER_RE = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

export function mergeLineRanges(ranges: readonly LineRange[]): LineRange[] {
  if (ranges.length <= 1) {
    return ranges.map((r) => ({ start: r.start, end: r.end }));
  }

  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const first = sorted[0];
  if (!first) {
    return [];
  }

  const merged: LineRange[] = [{ start: first.start, end: first.end }];
  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    const prev = merged[merged.length - 1];
    if (!curr || !prev) {
      continue;
    }
    if (curr.start <= prev.end + 1) {
      if (curr.end > prev.end) {
        prev.end = curr.end;
      }
    } else {
      merged.push({ start: curr.start, end: curr.end });
    }
  }
  return merged;
}

function finalizeEntry(entry: ParsedDiffEntry | null, out: ParsedDiffEntry[]): void {
  if (!entry || entry.isDeleted || entry.isBinary || !entry.filePath) {
    return;
  }
  if (entry.changedRanges.length === 0) {
    return;
  }
  entry.changedRanges = mergeLineRanges(entry.changedRanges);
  entry.addedLineCount = entry.changedRanges.reduce((sum, r) => sum + (r.end - r.start + 1), 0);
  out.push(entry);
}

function cleanDiffPath(rawPath: string): string {
  // Git appends a trailing tab to header paths that contain spaces.
  const withoutTab = rawPath.endsWith("\t") ? rawPath.slice(0, -1) : rawPath;
  return normalizePosixPath(withoutTab);
}

export function parseUnifiedDiff(rawDiff: string): ParsedDiffEntry[] {
  if (!rawDiff.trim()) {
    return [];
  }

  const lines = normalizeLineEndings(rawDiff).split("\n");
  const entries: ParsedDiffEntry[] = [];
  let current: ParsedDiffEntry | null = null;
  let inHeader = false;

  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      finalizeEntry(current, entries);
      current = {
        filePath: "",
        status: "modified",
        changedRanges: [],
        addedLineCount: 0,
        isBinary: false,
        isDeleted: false,
      };
      inHeader = true;
      continue;
    }

    if (!current) {
      continue;
    }

    if (line.startsWith("@@ ")) {
      inHeader = false;
      const match = HUNK_HEADER_RE.exec(line);
      if (match) {
        const newStart = Number(match[1]);
        const newCount = match[2] === undefined ? 1 : Number(match[2]);
        if (newCount > 0 && newStart > 0) {
          current.changedRanges.push({ start: newStart, end: newStart + newCount - 1 });
        }
      }
      continue;
    }

    if (!inHeader) {
      continue;
    }

    if (line.startsWith("deleted file mode ") || line === "+++ /dev/null") {
      current.isDeleted = true;
    } else if (line.startsWith("new file mode ") || line === "--- /dev/null") {
      current.status = "added";
    } else if (line.startsWith("rename to ")) {
      current.status = "renamed";
      current.filePath = cleanDiffPath(line.slice("rename to ".length));
    } else if (line.startsWith("+++ b/")) {
      current.filePath = cleanDiffPath(line.slice("+++ b/".length));
    } else if (
      (line.startsWith("Binary files ") && line.endsWith(" differ")) ||
      line === "GIT binary patch"
    ) {
      current.isBinary = true;
    }
  }

  finalizeEntry(current, entries);
  return entries;
}
