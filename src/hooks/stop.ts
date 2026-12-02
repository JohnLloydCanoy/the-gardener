import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { loadConfig } from "../config/loader.js";
import { collectGitDiff, resolveRepoRoot } from "../git/diff.js";
import { formatStopHookReason } from "../report/formatter.js";
import { runRules } from "../rules/index.js";
import { scanFile } from "../scanner/blocks.js";
import type {
  EngineOptions,
  Finding,
  ScanReport,
  StopHookInput,
  StopHookOutput,
} from "../types.js";
import { parseStopHookInput, readStdin } from "./io.js";

const MAX_STATE_RECORDS = 100;

interface StopTurnRecord {
  conversationId: string;
  turnKey: string;
  executionNum: number;
  diffHash: string;
  attempts: number;
  updatedAt: number;
}

interface StopStateFile {
  cacheVersion: 1;
  records: Record<string, StopTurnRecord>;
  lastDiffByConversation: Record<string, string>;
}

interface TranscriptAnalysis {
  parsed: boolean;
  userMessageCount: number;
  editedRepoThisTurn: boolean;
  maybeMutatedViaShell: boolean;
}

const MUTATING_TOOL_NAMES = new Set([
  "write_file",
  "edit_file",
  "write_to_file",
  "replace_file_content",
  "multi_replace_file_content",
  "create_file",
  "delete_file",
  "patch_file",
  "apply_patch",
  "write",
  "edit",
  "multiedit",
  "notebookedit",
]);

const SHELL_TOOL_NAMES = new Set(["run_command", "bash", "shell", "execute_command"]);

const PATH_ARG_KEYS = [
  "Path",
  "path",
  "TargetFile",
  "targetFile",
  "target_file",
  "file_path",
  "filePath",
  "AbsolutePath",
  "absolutePath",
  "CodeFile",
];

const READONLY_SHELL_RE =
  /^\s*(?:git\s+(?:status|diff|log|show|branch|rev-parse|ls-files)|ls|dir|pwd|cat|type|head|tail|rg|grep|find|where|which|echo|node\s+-v|npm\s+(?:test|run\s+typecheck)|npx\s+tsc\s+--noEmit|vitest|Get-ChildItem|Select-String|Get-Content)\b/i;

const SHELL_MUTATION_OR_CHAIN_RE =
  /[>|;&`\r\n]|\$\(|\b(?:Out-File|Set-Content|Add-Content|tee)\b/i;

function unwrapStringArg(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (typeof parsed === "string") {
        return parsed.trim();
      }
    } catch {
      // Plain text happened to begin and end with quotes rather than being JSON-encoded.
      return trimmed;
    }
  }
  return trimmed;
}

function isReadOnlyShellCommand(rawCmd: string): boolean {
  const cmd = unwrapStringArg(rawCmd);
  return cmd.length > 0 && !SHELL_MUTATION_OR_CHAIN_RE.test(cmd) && READONLY_SHELL_RE.test(cmd);
}

function normalizeForContainment(p: string): string {
  const resolved = resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function isPathInsideDir(targetPath: string, containerDir: string): boolean {
  const target = normalizeForContainment(targetPath);
  const dir = normalizeForContainment(containerDir);
  if (target === dir) {
    return true;
  }
  const prefix = dir.endsWith(sep) ? dir : `${dir}${sep}`;
  return target.startsWith(prefix);
}

function isUserEntry(entry: Record<string, unknown>): boolean {
  const role = typeof entry["role"] === "string" ? entry["role"].toLowerCase() : "";
  const source = typeof entry["source"] === "string" ? entry["source"].toLowerCase() : "";
  const type = typeof entry["type"] === "string" ? entry["type"].toLowerCase() : "";
  if (role === "user" || source === "user") {
    return true;
  }
  if (type === "user_input" || type === "user_message" || type === "user") {
    return true;
  }
  return typeof entry["userMessage"] === "string" || typeof entry["userInput"] === "string";
}

function extractToolCalls(entry: Record<string, unknown>): Array<{ name: string; args: Record<string, unknown> }> {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const pushCall = (item: unknown): void => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return;
    }
    const obj = item as Record<string, unknown>;
    const rawName = obj["name"] ?? obj["toolName"] ?? obj["tool"];
    if (typeof rawName !== "string" || !rawName) {
      return;
    }
    const rawArgs = obj["args"] ?? obj["arguments"] ?? obj["input"];
    const args =
      rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
        ? (rawArgs as Record<string, unknown>)
        : {};
    calls.push({ name: rawName, args });
  };

  for (const key of ["tool_calls", "toolCalls", "toolUses"]) {
    const arr = entry[key];
    if (Array.isArray(arr)) {
      arr.forEach(pushCall);
    }
  }
  if (entry["toolCall"]) {
    pushCall(entry["toolCall"]);
  }
  if (Array.isArray(entry["content"])) {
    for (const part of entry["content"]) {
      if (part && typeof part === "object" && (part as Record<string, unknown>)["type"] === "tool_use") {
        pushCall(part);
      }
    }
  }
  if (typeof entry["name"] === "string" && (entry["args"] || entry["arguments"] || entry["input"])) {
    pushCall(entry);
  }
  return calls;
}

function parseTranscriptEntries(raw: string): Record<string, unknown>[] | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // Try single JSON document (array or object with steps/messages/entries) first.
  if (trimmed.startsWith("[") || (trimmed.startsWith("{") && !trimmed.includes("\n{"))) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object");
      }
      if (parsed && typeof parsed === "object") {
        const obj = parsed as Record<string, unknown>;
        for (const key of ["steps", "messages", "entries", "events"]) {
          if (Array.isArray(obj[key])) {
            return (obj[key] as unknown[]).filter(
              (x): x is Record<string, unknown> => Boolean(x) && typeof x === "object",
            );
          }
        }
        return [obj];
      }
    } catch {
      // Expected for JSONL transcripts that start with '{' — fall through to line-by-line parsing.
    }
  }

  const entries: Record<string, unknown>[] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) {
      continue;
    }
    try {
      const obj = JSON.parse(t) as unknown;
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        entries.push(obj as Record<string, unknown>);
      }
    } catch {
      // Expected if a live JSONL transcript contains a partially flushed line.
    }
  }
  return entries.length > 0 ? entries : null;
}

export function inspectTranscriptForRepoEdits(
  transcriptPath: string | undefined,
  cwd: string,
  repoRoot: string,
  artifactDirectoryPath: string | undefined,
): TranscriptAnalysis {
  if (!transcriptPath) {
    return { parsed: false, userMessageCount: 0, editedRepoThisTurn: false, maybeMutatedViaShell: false };
  }

  let raw: string;
  try {
    raw = readFileSync(transcriptPath, "utf8");
  } catch {
    return { parsed: false, userMessageCount: 0, editedRepoThisTurn: false, maybeMutatedViaShell: false };
  }

  const entries = parseTranscriptEntries(raw);
  if (!entries) {
    return { parsed: false, userMessageCount: 0, editedRepoThisTurn: false, maybeMutatedViaShell: false };
  }

  let userMessageCount = 0;
  let lastUserIdx = -1;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry && isUserEntry(entry)) {
      userMessageCount += 1;
      lastUserIdx = i;
    }
  }

  let editedRepoThisTurn = false;
  let maybeMutatedViaShell = false;

  for (let i = lastUserIdx + 1; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) {
      continue;
    }
    for (const call of extractToolCalls(entry)) {
      const toolName = call.name.toLowerCase();
      if (MUTATING_TOOL_NAMES.has(toolName)) {
        let extractedPath: string | undefined;
        for (const key of PATH_ARG_KEYS) {
          const val = call.args[key];
          if (typeof val === "string") {
            const candidate = unwrapStringArg(val);
            if (candidate.length > 0) {
              extractedPath = candidate;
              break;
            }
          }
        }
        if (!extractedPath) {
          editedRepoThisTurn = true;
          continue;
        }
        const resolvedTarget = resolve(cwd, extractedPath);
        const insideArtifact =
          artifactDirectoryPath !== undefined &&
          artifactDirectoryPath.length > 0 &&
          isPathInsideDir(resolvedTarget, artifactDirectoryPath);
        if (!insideArtifact && isPathInsideDir(resolvedTarget, repoRoot)) {
          editedRepoThisTurn = true;
        }
      } else if (SHELL_TOOL_NAMES.has(toolName)) {
        const cmd = call.args["CommandLine"] ?? call.args["command"] ?? call.args["cmd"];
        if (typeof cmd !== "string" || !isReadOnlyShellCommand(cmd)) {
          maybeMutatedViaShell = true;
        }
      }
    }
  }

  return { parsed: true, userMessageCount, editedRepoThisTurn, maybeMutatedViaShell };
}

function getStopStatePath(): string {
  const pluginData = process.env["PLUGIN_DATA"]?.trim();
  const baseDir = pluginData && pluginData.length > 0 ? pluginData : join(tmpdir(), "agy-gardener-cache");
  return join(baseDir, "stop-state.json");
}

function emptyStopState(): StopStateFile {
  return { cacheVersion: 1, records: {}, lastDiffByConversation: {} };
}

function loadStopState(statePath: string): StopStateFile {
  try {
    const raw = readFileSync(statePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<StopStateFile>;
    if (
      parsed.cacheVersion !== 1 ||
      !parsed.records ||
      typeof parsed.records !== "object" ||
      !parsed.lastDiffByConversation ||
      typeof parsed.lastDiffByConversation !== "object"
    ) {
      return emptyStopState();
    }
    return {
      cacheVersion: 1,
      records: parsed.records,
      lastDiffByConversation: parsed.lastDiffByConversation,
    };
  } catch {
    return emptyStopState();
  }
}

function saveStopState(statePath: string, state: StopStateFile): void {
  const entries = Object.entries(state.records);
  if (entries.length > MAX_STATE_RECORDS) {
    entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    state.records = Object.fromEntries(entries.slice(0, MAX_STATE_RECORDS));
  }

  try {
    mkdirSync(dirname(statePath), { recursive: true });
    const serialized = JSON.stringify(state);
    const tmpPath = `${statePath}.${process.pid}.tmp`;
    try {
      writeFileSync(tmpPath, serialized, "utf8");
      renameSync(tmpPath, statePath);
    } catch {
      try {
        unlinkSync(tmpPath);
      } catch {
        // Intentional best-effort cleanup when temp file was never created or already locked.
      }
      writeFileSync(statePath, serialized, "utf8");
    }
  } catch (err) {
    process.stderr.write(
      `[the-gardener] Unable to write stop-state.json: ${err instanceof Error ? err.message : String(err)}\n`,
    );
  }
}

function computeTurnKey(input: StopHookInput, transcript: TranscriptAnalysis): string {
  if (transcript.parsed && transcript.userMessageCount > 0) {
    return `${input.conversationId}:turn:${transcript.userMessageCount}`;
  }
  const inputHash = createHash("sha256")
    .update(input.lastUserInput ?? "")
    .digest("hex")
    .slice(0, 16);
  return `${input.conversationId}:input:${inputHash}`;
}

export function runScan(
  cwd: string,
  options?: EngineOptions,
  knownRepoRoot?: string,
): ScanReport {
  const startMs = Date.now();
  let resolvedRepoRoot = knownRepoRoot;
  let effectiveOptions = options;

  if (effectiveOptions === undefined) {
    if (resolvedRepoRoot === undefined) {
      const rootRes = resolveRepoRoot(cwd);
      if (!rootRes.ok) {
        return {
          findings: [],
          errorCount: 0,
          warnCount: 0,
          changedFiles: 0,
          addedLines: 0,
          durationMs: Date.now() - startMs,
          diffHash: createHash("sha256").update("EMPTY").digest("hex"),
          skippedFiles: 0,
          truncatedByDeadline: false,
          skipReason: rootRes.reason,
        };
      }
      resolvedRepoRoot = rootRes.repoRoot;
    }
    effectiveOptions = loadConfig(cwd, resolvedRepoRoot);
  }

  const deadlineMs = startMs + effectiveOptions.limits.deadlineMs;
  const diff = collectGitDiff(cwd, effectiveOptions, deadlineMs, resolvedRepoRoot);

  if (diff.skipReason !== undefined || diff.files.length === 0) {
    return {
      findings: [],
      errorCount: 0,
      warnCount: 0,
      changedFiles: diff.totalChangedFiles,
      addedLines: diff.totalAddedLines,
      durationMs: Date.now() - startMs,
      diffHash: diff.diffHash,
      skippedFiles: diff.skippedFiles,
      truncatedByDeadline: diff.truncatedByDeadline,
      ...(diff.skipReason !== undefined ? { skipReason: diff.skipReason } : {}),
    };
  }

  const findings: Finding[] = [];
  let truncatedByDeadline = diff.truncatedByDeadline;

  for (const file of diff.files) {
    if (Date.now() > deadlineMs) {
      truncatedByDeadline = true;
      break;
    }
    const scanned = scanFile(file);
    findings.push(...runRules(scanned, file, effectiveOptions));
  }

  let errorCount = 0;
  let warnCount = 0;
  for (const f of findings) {
    if (f.severity === "error") {
      errorCount += 1;
    } else {
      warnCount += 1;
    }
  }

  return {
    findings,
    errorCount,
    warnCount,
    changedFiles: diff.totalChangedFiles,
    addedLines: diff.totalAddedLines,
    durationMs: Date.now() - startMs,
    diffHash: diff.diffHash,
    skippedFiles: diff.skippedFiles,
    truncatedByDeadline,
  };
}

export function evaluateStopHook(
  input: StopHookInput,
  options?: EngineOptions,
): StopHookOutput {
  // Gate 1: Only evaluate normal NO_TOOL_CALL stops when the agent is fully idle.
  if (input.terminationReason !== "NO_TOOL_CALL" || input.fullyIdle === false) {
    return {};
  }

  const targetCwd = input.cwd || input.workspacePaths?.[0];
  if (!targetCwd) {
    return {};
  }

  const rootRes = resolveRepoRoot(targetCwd);
  if (!rootRes.ok) {
    return {};
  }

  const effectiveOptions = options ?? loadConfig(targetCwd, rootRes.repoRoot);
  if (!effectiveOptions.enabled) {
    return {};
  }

  // Gate 3 (secondary fast-path): single-retry turns already in continuation.
  if (input.continuationActive === true && effectiveOptions.maxStopRetries <= 1) {
    return {};
  }

  // Turn Activity / Dirty-Tree Guard.
  const transcript = inspectTranscriptForRepoEdits(
    input.transcriptPath,
    targetCwd,
    rootRes.repoRoot,
    input.artifactDirectoryPath,
  );
  if (transcript.parsed && !transcript.editedRepoThisTurn && !transcript.maybeMutatedViaShell) {
    return {};
  }

  const startMs = Date.now();
  const deadlineMs = startMs + effectiveOptions.limits.deadlineMs;
  const diff = collectGitDiff(targetCwd, effectiveOptions, deadlineMs, rootRes.repoRoot);
  if (diff.skipReason !== undefined || diff.files.length === 0) {
    return {};
  }

  const statePath = getStopStatePath();
  const state = loadStopState(statePath);
  const turnKey = computeTurnKey(input, transcript);
  const prevTurn = state.records[turnKey];
  const prevConvDiff = state.lastDiffByConversation[input.conversationId];

  // Gate 2: Mandatory turn-scoped retry cap & diffHash deduplication.
  if ((prevTurn?.attempts ?? 0) >= effectiveOptions.maxStopRetries) {
    return {};
  }
  if (prevTurn && prevTurn.diffHash === diff.diffHash) {
    return {};
  }
  if (!transcript.editedRepoThisTurn && prevConvDiff !== undefined && prevConvDiff === diff.diffHash) {
    return {};
  }

  const findings: Finding[] = [];
  let truncatedByDeadline = diff.truncatedByDeadline;
  for (const file of diff.files) {
    if (Date.now() > deadlineMs) {
      truncatedByDeadline = true;
      break;
    }
    const scanned = scanFile(file);
    findings.push(...runRules(scanned, file, effectiveOptions));
  }

  let errorCount = 0;
  let warnCount = 0;
  for (const f of findings) {
    if (f.severity === "error") {
      errorCount += 1;
    } else {
      warnCount += 1;
    }
  }

  const blockingCount = effectiveOptions.blockOn === "warn" ? findings.length : errorCount;
  state.lastDiffByConversation[input.conversationId] = diff.diffHash;

  if (blockingCount === 0) {
    saveStopState(statePath, state);
    return {};
  }

  state.records[turnKey] = {
    conversationId: input.conversationId,
    turnKey,
    executionNum: input.executionNum,
    diffHash: diff.diffHash,
    attempts: (prevTurn?.attempts ?? 0) + 1,
    updatedAt: Date.now(),
  };
  saveStopState(statePath, state);

  const report: ScanReport = {
    findings,
    errorCount,
    warnCount,
    changedFiles: diff.totalChangedFiles,
    addedLines: diff.totalAddedLines,
    durationMs: Date.now() - startMs,
    diffHash: diff.diffHash,
    skippedFiles: diff.skippedFiles,
    truncatedByDeadline,
  };

  return {
    decision: "continue",
    reason: formatStopHookReason(report, effectiveOptions.blockOn),
  };
}

export async function handleStopHookFromStdin(
  options?: EngineOptions,
): Promise<StopHookOutput> {
  const raw = await readStdin();
  const input = parseStopHookInput(raw);
  if (!input) {
    return {};
  }
  return evaluateStopHook(input, options);
}
