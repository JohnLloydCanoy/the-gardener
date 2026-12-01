import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import { resolve } from "node:path";
import type { DiffFile, DiffResult, DiffSkipReason, EngineOptions, LineRange } from "../types.js";
import { isIgnoredPath, normalizeLineEndings, normalizePosixPath, readSafeTextFile } from "./filter.js";
import { mergeLineRanges, parseUnifiedDiff, type ParsedDiffEntry } from "./parser.js";

const GIT_MAX_BUFFER = 10 * 1024 * 1024;

type GitExecResult =
  | { ok: true; stdout: string }
  | { ok: false; missingGit: boolean };

function execGit(cwd: string, args: readonly string[]): GitExecResult {
  try {
    const stdout = execFileSync("git", ["-c", "core.quotepath=false", ...args], {
      cwd,
      encoding: "utf8",
      maxBuffer: GIT_MAX_BUFFER,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, stdout };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return { ok: false, missingGit: code === "ENOENT" };
  }
}

export function resolveRepoRoot(
  cwd: string,
): { ok: true; repoRoot: string } | { ok: false; reason: "not-a-git-repo" | "git-unavailable" } {
  try {
    if (!statSync(cwd).isDirectory()) {
      return { ok: false, reason: "not-a-git-repo" };
    }
  } catch {
    // Expected when cwd does not exist or cannot be accessed; avoid falsely logging missing git binary.
    return { ok: false, reason: "not-a-git-repo" };
  }

  const res = execGit(cwd, ["rev-parse", "--show-toplevel"]);
  if (!res.ok) {
    if (res.missingGit) {
      process.stderr.write("[the-gardener] git binary not found on PATH; skipping diff check.\n");
      return { ok: false, reason: "git-unavailable" };
    }
    return { ok: false, reason: "not-a-git-repo" };
  }
  const trimmed = res.stdout.trim();
  return trimmed ? { ok: true, repoRoot: resolve(trimmed) } : { ok: false, reason: "not-a-git-repo" };
}

function emptyDiffResult(repoRoot: string, skipReason?: DiffSkipReason): DiffResult {
  return {
    repoRoot,
    files: [],
    diffHash: createHash("sha256").update("EMPTY").digest("hex"),
    totalChangedFiles: 0,
    totalAddedLines: 0,
    skippedFiles: 0,
    truncatedByDeadline: false,
    ...(skipReason !== undefined ? { skipReason } : {}),
  };
}

function clampRanges(ranges: readonly LineRange[], lineCount: number): LineRange[] {
  if (lineCount <= 0) {
    return [];
  }
  const clamped: LineRange[] = [];
  for (const r of ranges) {
    const start = Math.max(1, r.start);
    const end = Math.min(lineCount, r.end);
    if (start <= end) {
      clamped.push({ start, end });
    }
  }
  return mergeLineRanges(clamped);
}

function collectTrackedEntries(repoRoot: string): { entries: ParsedDiffEntry[]; rawDiff: string } {
  const diffRes = execGit(repoRoot, ["diff", "-U0", "--no-color", "HEAD"]);
  if (diffRes.ok) {
    const raw = normalizeLineEndings(diffRes.stdout);
    return { entries: parseUnifiedDiff(raw), rawDiff: raw };
  }

  // Fallback for unborn HEAD (git init with zero commits): combine staged and unstaged diffs.
  const cachedRes = execGit(repoRoot, ["diff", "--cached", "-U0", "--no-color"]);
  const unstagedRes = execGit(repoRoot, ["diff", "-U0", "--no-color"]);
  const cachedRaw = cachedRes.ok ? normalizeLineEndings(cachedRes.stdout) : "";
  const unstagedRaw = unstagedRes.ok ? normalizeLineEndings(unstagedRes.stdout) : "";

  const byPath = new Map<string, ParsedDiffEntry>();
  for (const entry of [...parseUnifiedDiff(cachedRaw), ...parseUnifiedDiff(unstagedRaw)]) {
    const existing = byPath.get(entry.filePath);
    if (!existing) {
      byPath.set(entry.filePath, { ...entry, status: "added" });
    } else {
      existing.changedRanges = mergeLineRanges([...existing.changedRanges, ...entry.changedRanges]);
    }
  }

  return {
    entries: Array.from(byPath.values()),
    rawDiff: `${cachedRaw}\n---\n${unstagedRaw}`,
  };
}

function collectUntrackedPaths(repoRoot: string): string[] {
  const res = execGit(repoRoot, ["ls-files", "--others", "--exclude-standard", "-z"]);
  if (!res.ok || !res.stdout) {
    return [];
  }
  return res.stdout
    .split("\0")
    .filter((p) => p.length > 0)
    .map(normalizePosixPath)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function collectGitDiff(
  cwd: string,
  options: EngineOptions,
  deadlineMs = Date.now() + options.limits.deadlineMs,
  knownRepoRoot?: string,
): DiffResult {
  let repoRoot = knownRepoRoot;
  if (!repoRoot) {
    const rootRes = resolveRepoRoot(cwd);
    if (!rootRes.ok) {
      return emptyDiffResult("", rootRes.reason);
    }
    repoRoot = rootRes.repoRoot;
  }

  const { entries: trackedEntries, rawDiff } = collectTrackedEntries(repoRoot);
  const untrackedPaths = collectUntrackedPaths(repoRoot);

  const trackedMap = new Map<string, ParsedDiffEntry>();
  for (const entry of trackedEntries) {
    if (!isIgnoredPath(entry.filePath, options.ignore)) {
      trackedMap.set(entry.filePath, entry);
    }
  }

  const filteredUntracked = untrackedPaths.filter(
    (p) => !trackedMap.has(p) && !isIgnoredPath(p, options.ignore),
  );

  const totalCandidates = trackedMap.size + filteredUntracked.length;
  if (totalCandidates > options.limits.maxChangedFiles) {
    process.stderr.write(
      `[the-gardener] Skipping diff check: ${totalCandidates} changed files exceeds limit (${options.limits.maxChangedFiles}).\n`,
    );
    return emptyDiffResult(repoRoot, "max-changed-files-exceeded");
  }

  const hash = createHash("sha256");
  hash.update("DIFF:\n");
  hash.update(rawDiff);

  const files: DiffFile[] = [];
  let skippedFiles = 0;
  let totalAddedLines = 0;
  let truncatedByDeadline = false;

  const sortedTracked = Array.from(trackedMap.values()).sort((a, b) =>
    a.filePath < b.filePath ? -1 : a.filePath > b.filePath ? 1 : 0,
  );

  for (const entry of sortedTracked) {
    if (Date.now() > deadlineMs) {
      truncatedByDeadline = true;
      break;
    }
    const absolutePath = resolve(repoRoot, entry.filePath);
    const read = readSafeTextFile(absolutePath, options.limits.maxFileSizeKb);
    if (!read.ok) {
      skippedFiles += 1;
      continue;
    }
    const lineCount = read.content.length === 0 ? 0 : read.content.split("\n").length;
    const changedRanges = clampRanges(entry.changedRanges, lineCount);
    if (changedRanges.length === 0) {
      continue;
    }
    const addedLineCount = changedRanges.reduce((sum, r) => sum + (r.end - r.start + 1), 0);
    totalAddedLines += addedLineCount;
    files.push({
      filePath: entry.filePath,
      absolutePath,
      status: entry.status,
      changedRanges,
      addedLineCount,
      content: read.content,
      lineCount,
    });
  }

  for (const filePath of filteredUntracked) {
    if (Date.now() > deadlineMs) {
      truncatedByDeadline = true;
      break;
    }
    const absolutePath = resolve(repoRoot, filePath);
    const read = readSafeTextFile(absolutePath, options.limits.maxFileSizeKb);
    if (!read.ok) {
      skippedFiles += 1;
      continue;
    }
    hash.update(`\0UNTRACKED:${filePath}\0`);
    hash.update(read.content);

    const lineCount = read.content.length === 0 ? 0 : read.content.split("\n").length;
    if (lineCount === 0) {
      continue;
    }
    totalAddedLines += lineCount;
    files.push({
      filePath,
      absolutePath,
      status: "untracked",
      changedRanges: [{ start: 1, end: lineCount }],
      addedLineCount: lineCount,
      content: read.content,
      lineCount,
    });
  }

  return {
    repoRoot,
    files,
    diffHash: hash.digest("hex"),
    totalChangedFiles: files.length,
    totalAddedLines,
    skippedFiles,
    truncatedByDeadline,
  };
}
