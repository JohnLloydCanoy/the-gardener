export type Severity = "error" | "warn";
export type RuleSeverityConfig = Severity | "off";

export type RuleId =
  | "silent-errors/empty-catch"
  | "silent-errors/swallowed-error"
  | "diff-bloat/stray-debugger"
  | "diff-bloat/stray-debug-log"
  | "diff-bloat/excessive-comment-churn"
  | "anti-cheating/safety-suppression"
  | "anti-cheating/unsafe-type-cast"
  | "anti-cheating/skipped-test"
  | "anti-cheating/unimplemented-stub";

export const ALL_RULE_IDS: readonly RuleId[] = [
  "silent-errors/empty-catch",
  "silent-errors/swallowed-error",
  "diff-bloat/stray-debugger",
  "diff-bloat/stray-debug-log",
  "diff-bloat/excessive-comment-churn",
  "anti-cheating/safety-suppression",
  "anti-cheating/unsafe-type-cast",
  "anti-cheating/skipped-test",
  "anti-cheating/unimplemented-stub",
] as const;

export const DEFAULT_RULE_SEVERITIES: Readonly<Record<RuleId, RuleSeverityConfig>> = {
  "silent-errors/empty-catch": "error",
  "silent-errors/swallowed-error": "warn",
  "diff-bloat/stray-debugger": "error",
  "diff-bloat/stray-debug-log": "warn",
  "diff-bloat/excessive-comment-churn": "warn",
  "anti-cheating/safety-suppression": "error",
  "anti-cheating/unsafe-type-cast": "warn",
  "anti-cheating/skipped-test": "error",
  "anti-cheating/unimplemented-stub": "error",
};

export interface LineRange {
  start: number;
  end: number;
}

export interface DiffFile {
  filePath: string;
  absolutePath: string;
  status: "modified" | "added" | "renamed" | "untracked";
  changedRanges: LineRange[];
  addedLineCount: number;
  content: string;
  lineCount: number;
}

export type DiffSkipReason =
  | "not-a-git-repo"
  | "git-unavailable"
  | "max-changed-files-exceeded"
  | "deadline-exceeded";

export interface DiffResult {
  repoRoot: string;
  files: DiffFile[];
  diffHash: string;
  totalChangedFiles: number;
  totalAddedLines: number;
  skippedFiles: number;
  truncatedByDeadline: boolean;
  skipReason?: DiffSkipReason;
}

export type SyntaxFamily = "brace" | "python" | "generic";

export interface TokenSpan {
  line: number;
  col: number;
  endLine: number;
  text: string;
}

export interface BodyLine {
  line: number;
  text: string;
}

export interface CatchBlock {
  startLine: number;
  startCol: number;
  bodyStartLine: number;
  endLine: number;
  bodyCodeLines: BodyLine[];
  bodyComments: TokenSpan[];
  hasLogOrRethrow: boolean;
  bareFallbackReturn: string | null;
  enclosingFunctionName?: string;
}

export interface FunctionBlock {
  startLine: number;
  bodyStartLine: number;
  endLine: number;
  name: string;
  bodyCodeLines: BodyLine[];
  bodyComments: TokenSpan[];
  isAbstractOrProtocol: boolean;
}

export interface ScannedFile {
  filePath: string;
  extension: string;
  syntaxFamily: SyntaxFamily;
  lines: string[];
  codeLines: string[];
  commentTokens: TokenSpan[];
  stringTokens: TokenSpan[];
  commentOnlyLines: Set<number>;
  docCommentLines: Set<number>;
  braceDesynced: boolean;
  catchBlocks: CatchBlock[];
  functionBlocks: FunctionBlock[];
}

export interface Finding {
  ruleId: RuleId;
  severity: Severity;
  filePath: string;
  line: number;
  col: number;
  message: string;
  snippet?: string;
}

export type TerminationReason =
  | "NO_TOOL_CALL"
  | "MAX_INVOCATIONS"
  | "MAX_FORCED_INVOCATIONS"
  | "MAX_TOKEN_BUDGET_EXCEEDED"
  | "ERROR"
  | "USER_CANCELED"
  | "TERMINAL_STEP_TYPE"
  | "TERMINAL_CUSTOM_HOOK"
  | "INJECTED_RESPONSE";

export interface StopHookInput {
  conversationId: string;
  workspacePaths?: string[];
  transcriptPath?: string;
  artifactDirectoryPath?: string;
  modelName?: string;
  lastUserInput?: string;
  hookEventName: "Stop";
  cwd: string;
  executionNum: number;
  terminationReason: TerminationReason;
  error?: string;
  fullyIdle?: boolean;
  continuationActive?: boolean;
}

export type StopHookOutput =
  | Record<string, never>
  | { decision: "continue"; reason: string };

export interface EngineLimits {
  maxChangedFiles: number;
  maxFileSizeKb: number;
  maxCommentRatio: number;
  minCommentChurnLines: number;
  deadlineMs: number;
}

export interface EngineOptions {
  enabled: boolean;
  blockOn: Severity;
  maxStopRetries: number;
  ignore: string[];
  allowCommentedCatch: boolean;
  limits: EngineLimits;
  rules: Record<RuleId, RuleSeverityConfig>;
  isSuppressed?: (scanned: ScannedFile, finding: Finding) => boolean;
}

export interface ScanReport {
  findings: Finding[];
  errorCount: number;
  warnCount: number;
  changedFiles: number;
  addedLines: number;
  durationMs: number;
  diffHash: string;
  skippedFiles: number;
  truncatedByDeadline: boolean;
  skipReason?: DiffSkipReason;
}

export const DEFAULT_ENGINE_OPTIONS: EngineOptions = {
  enabled: true,
  blockOn: "error",
  maxStopRetries: 1,
  ignore: [],
  allowCommentedCatch: false,
  limits: {
    maxChangedFiles: 50,
    maxFileSizeKb: 250,
    maxCommentRatio: 0.6,
    minCommentChurnLines: 12,
    deadlineMs: 4000,
  },
  rules: { ...DEFAULT_RULE_SEVERITIES },
};
