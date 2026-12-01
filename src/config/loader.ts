import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { ALL_RULE_IDS, DEFAULT_ENGINE_OPTIONS, type EngineOptions } from "../types.js";
import { parseGardenerConfig, type ParsedGardenerConfig } from "./schema.js";

const CONFIG_FILENAME = ".gardener.json";

export function cloneDefaultEngineOptions(): EngineOptions {
  return {
    ...DEFAULT_ENGINE_OPTIONS,
    ignore: [...DEFAULT_ENGINE_OPTIONS.ignore],
    limits: { ...DEFAULT_ENGINE_OPTIONS.limits },
    rules: { ...DEFAULT_ENGINE_OPTIONS.rules },
  };
}

function sameDir(a: string, b: string): boolean {
  const resolvedA = resolve(a);
  const resolvedB = resolve(b);
  return process.platform === "win32"
    ? resolvedA.toLowerCase() === resolvedB.toLowerCase()
    : resolvedA === resolvedB;
}

function findConfigPath(cwd: string, repoRoot?: string): string | null {
  const cwdCandidate = join(resolve(cwd), CONFIG_FILENAME);
  if (existsSync(cwdCandidate)) {
    return cwdCandidate;
  }
  if (repoRoot && !sameDir(cwd, repoRoot)) {
    const rootCandidate = join(resolve(repoRoot), CONFIG_FILENAME);
    if (existsSync(rootCandidate)) {
      return rootCandidate;
    }
  }
  return null;
}

function warnInvalidConfig(reason: string): void {
  process.stderr.write(
    `[the-gardener] Invalid ${CONFIG_FILENAME} (${reason}); falling back to defaults.\n`,
  );
}

function mergeConfig(data: ParsedGardenerConfig): EngineOptions {
  const defaults = cloneDefaultEngineOptions();
  const mergedRules = { ...defaults.rules };

  if (data.rules) {
    for (const ruleId of ALL_RULE_IDS) {
      const severity = data.rules[ruleId];
      if (severity !== undefined) {
        mergedRules[ruleId] = severity;
      }
    }
  }

  return {
    enabled: data.enabled ?? defaults.enabled,
    blockOn: data.blockOn ?? defaults.blockOn,
    maxStopRetries: data.maxStopRetries ?? defaults.maxStopRetries,
    ignore: data.ignore ? [...data.ignore] : defaults.ignore,
    allowCommentedCatch: data.allowCommentedCatch ?? defaults.allowCommentedCatch,
    limits: {
      maxChangedFiles: data.limits?.maxChangedFiles ?? defaults.limits.maxChangedFiles,
      maxFileSizeKb: data.limits?.maxFileSizeKb ?? defaults.limits.maxFileSizeKb,
      maxCommentRatio: data.limits?.maxCommentRatio ?? defaults.limits.maxCommentRatio,
      minCommentChurnLines:
        data.limits?.minCommentChurnLines ?? defaults.limits.minCommentChurnLines,
      deadlineMs: data.limits?.deadlineMs ?? defaults.limits.deadlineMs,
    },
    rules: mergedRules,
  };
}

export function loadConfig(cwd: string, repoRoot?: string): EngineOptions {
  const configPath = findConfigPath(cwd, repoRoot);
  if (!configPath) {
    return cloneDefaultEngineOptions();
  }

  let rawText: string;
  try {
    if (!statSync(configPath).isFile()) {
      warnInvalidConfig("not a regular file");
      return cloneDefaultEngineOptions();
    }
    rawText = readFileSync(configPath, "utf8");
  } catch (err) {
    warnInvalidConfig(err instanceof Error ? err.message : String(err));
    return cloneDefaultEngineOptions();
  }

  const cleaned = rawText.startsWith("\uFEFF") ? rawText.slice(1) : rawText;

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned) as unknown;
  } catch (err) {
    warnInvalidConfig(err instanceof Error ? err.message : "invalid JSON");
    return cloneDefaultEngineOptions();
  }

  const validated = parseGardenerConfig(parsedJson);
  if (!validated.ok) {
    warnInvalidConfig(validated.error);
    return cloneDefaultEngineOptions();
  }

  return mergeConfig(validated.data);
}
