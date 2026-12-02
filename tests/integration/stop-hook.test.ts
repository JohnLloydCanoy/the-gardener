import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const bundlePath = resolve(rootDir, "dist/gardener.mjs");
const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function createSeededRepo(): string {
  const dir = createTempDir("gardener-int-repo-");
  git(dir, "init");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test User");
  writeFileSync(join(dir, "index.ts"), "export const ok = 1;\n", "utf8");
  git(dir, "add", "index.ts");
  git(dir, "commit", "-m", "initial");
  return dir;
}

function runStopHook(
  payload: Record<string, unknown> | string,
  pluginDataDir?: string,
): { status: number | null; stdout: string; stderr: string; elapsedMs: number } {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (pluginDataDir !== undefined) {
    env["PLUGIN_DATA"] = pluginDataDir;
  } else {
    delete env["PLUGIN_DATA"];
  }

  const input = typeof payload === "string" ? payload : JSON.stringify(payload);
  const start = performance.now();
  const res = spawnSync(process.execPath, [bundlePath, "--hook", "stop"], {
    input,
    encoding: "utf8",
    env,
    cwd: rootDir,
  });
  const elapsedMs = performance.now() - start;

  return {
    status: res.status,
    stdout: res.stdout.trim(),
    stderr: res.stderr,
    elapsedMs,
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("dist/gardener.mjs --hook stop integration", () => {
  it("blocks seeded error-severity bugs in a temp git repo within latency ceiling", () => {
    const repo = createSeededRepo();
    const pluginData = createTempDir("gardener-data-");
    writeFileSync(
      join(repo, "index.ts"),
      "export const ok = 1;\n// @ts-ignore\ntry { run(); } catch (e) {}\n",
      "utf8",
    );

    const res = runStopHook(
      {
        conversationId: "conv-1",
        hookEventName: "Stop",
        cwd: repo,
        executionNum: 1,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
        continuationActive: false,
        lastUserInput: "Add error handling",
      },
      pluginData,
    );

    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as { decision?: string; reason?: string };
    expect(parsed.decision).toBe("continue");
    expect(parsed.reason).toContain("anti-cheating/safety-suppression");
    expect(parsed.reason).toContain("silent-errors/empty-catch");
    expect(res.elapsedMs).toBeLessThan(1500);
  });

  it("allows stop on warn-only diffs (as any in production .ts)", () => {
    const repo = createSeededRepo();
    const pluginData = createTempDir("gardener-data-");
    writeFileSync(join(repo, "index.ts"), "export const ok = (1 as any);\n", "utf8");

    const res = runStopHook(
      {
        conversationId: "conv-warn",
        hookEventName: "Stop",
        cwd: repo,
        executionNum: 1,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
        lastUserInput: "Cast value",
      },
      pluginData,
    );

    expect(res.status).toBe(0);
    expect(JSON.parse(res.stdout)).toEqual({});
  });

  it("blocks on brand-new untracked file on call 1 and allows call 2 via stop-state.json", () => {
    const repo = createSeededRepo();
    const pluginData = createTempDir("gardener-data-");
    writeFileSync(join(repo, "brand-new.ts"), "try { work(); } catch (e) {}\n", "utf8");

    const payload = {
      conversationId: "conv-untracked",
      hookEventName: "Stop",
      cwd: repo,
      executionNum: 1,
      terminationReason: "NO_TOOL_CALL",
      fullyIdle: true,
      continuationActive: false,
      lastUserInput: "Create brand-new.ts",
    };

    const call1 = runStopHook(payload, pluginData);
    expect(call1.status).toBe(0);
    expect((JSON.parse(call1.stdout) as { decision?: string }).decision).toBe("continue");

    const call2 = runStopHook({ ...payload, executionNum: 2 }, pluginData);
    expect(call2.status).toBe(0);
    expect(JSON.parse(call2.stdout)).toEqual({});
  });

  it("uses a turn-scoped retry budget so blocking Turn 1 does not silence Turn 2", () => {
    const repo = createSeededRepo();
    const pluginData = createTempDir("gardener-data-");
    writeFileSync(join(repo, "index.ts"), "export const ok = 1;\ntry { a(); } catch (e) {}\n", "utf8");

    const turn1 = runStopHook(
      {
        conversationId: "conv-turns",
        hookEventName: "Stop",
        cwd: repo,
        executionNum: 1,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
        continuationActive: false,
        lastUserInput: "Task A",
      },
      pluginData,
    );
    expect((JSON.parse(turn1.stdout) as { decision?: string }).decision).toBe("continue");

    // Turn 2 edits code with a new error -> must get a fresh retry budget.
    writeFileSync(
      join(repo, "index.ts"),
      "export const ok = 1;\ndebugger;\n",
      "utf8",
    );
    const turn2 = runStopHook(
      {
        conversationId: "conv-turns",
        hookEventName: "Stop",
        cwd: repo,
        executionNum: 2,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
        continuationActive: false,
        lastUserInput: "Task B",
      },
      pluginData,
    );
    expect((JSON.parse(turn2.stdout) as { decision?: string }).decision).toBe("continue");
  });

  it("honors continuationActive, fullyIdle=false, and non-NO_TOOL_CALL gates", () => {
    const repo = createSeededRepo();
    const pluginData = createTempDir("gardener-data-");
    writeFileSync(join(repo, "index.ts"), "debugger;\n", "utf8");

    const base = {
      conversationId: "conv-gates",
      hookEventName: "Stop",
      cwd: repo,
      executionNum: 1,
      terminationReason: "NO_TOOL_CALL",
      fullyIdle: true,
      lastUserInput: "Check gates",
    };

    expect(JSON.parse(runStopHook({ ...base, continuationActive: true }, pluginData).stdout)).toEqual({});
    expect(JSON.parse(runStopHook({ ...base, fullyIdle: false }, pluginData).stdout)).toEqual({});
    expect(
      JSON.parse(runStopHook({ ...base, terminationReason: "USER_CANCELED" }, pluginData).stdout),
    ).toEqual({});
  });

  it("skips read-only Q&A and /plan artifact-only turns on a dirty tree, but blocks repo-editing turns", () => {
    const repo = createSeededRepo();
    const pluginData = createTempDir("gardener-data-");
    const artifactDir = createTempDir("gardener-artifacts-");
    const transcriptFile = join(artifactDir, "transcript.jsonl");

    // Pre-existing uncommitted bug in repo.
    writeFileSync(join(repo, "index.ts"), "export const ok = 1;\ndebugger;\n", "utf8");

    // 1. Read-only Q&A transcript -> must skip.
    writeFileSync(
      transcriptFile,
      [
        JSON.stringify({ role: "user", content: "Explain index.ts" }),
        JSON.stringify({ role: "assistant", tool_calls: [{ name: "read_file", args: { Path: join(repo, "index.ts") } }] }),
      ].join("\n"),
      "utf8",
    );
    const qaRes = runStopHook(
      {
        conversationId: "conv-dirty",
        hookEventName: "Stop",
        cwd: repo,
        transcriptPath: transcriptFile,
        artifactDirectoryPath: artifactDir,
        executionNum: 1,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
      },
      pluginData,
    );
    expect(JSON.parse(qaRes.stdout)).toEqual({});

    // 2. /plan turn that writes ONLY inside artifactDirectoryPath -> must skip!
    writeFileSync(
      transcriptFile,
      [
        JSON.stringify({ role: "user", content: "/plan add login" }),
        JSON.stringify({
          role: "assistant",
          tool_calls: [{ name: "write_file", args: { Path: join(artifactDir, "plan.md") } }],
        }),
      ].join("\n"),
      "utf8",
    );
    const planRes = runStopHook(
      {
        conversationId: "conv-dirty",
        hookEventName: "Stop",
        cwd: repo,
        transcriptPath: transcriptFile,
        artifactDirectoryPath: artifactDir,
        executionNum: 2,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
      },
      pluginData,
    );
    expect(JSON.parse(planRes.stdout)).toEqual({});

    // 3. Repo-mutating turn -> must block!
    writeFileSync(
      transcriptFile,
      [
        JSON.stringify({ role: "user", content: "Edit index.ts" }),
        JSON.stringify({
          role: "assistant",
          tool_calls: [{ name: "write_file", args: { Path: join(repo, "index.ts") } }],
        }),
      ].join("\n"),
      "utf8",
    );
    const editRes = runStopHook(
      {
        conversationId: "conv-dirty",
        hookEventName: "Stop",
        cwd: repo,
        transcriptPath: transcriptFile,
        artifactDirectoryPath: artifactDir,
        executionNum: 3,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
      },
      pluginData,
    );
    expect((JSON.parse(editRes.stdout) as { decision?: string }).decision).toBe("continue");
  });

  it("handles real Antigravity JSON-quoted transcript args and shell redirection/chaining", () => {
    const repo = createSeededRepo();
    const pluginData = createTempDir("gardener-data-");
    const artifactDir = createTempDir("gardener-artifacts-");
    const transcriptFile = join(artifactDir, "transcript.jsonl");

    // Pre-existing uncommitted bug in repo.
    writeFileSync(join(repo, "index.ts"), "export const ok = 1;\ndebugger;\n", "utf8");

    const runWithTranscript = (
      conversationId: string,
      userText: string,
      toolCall: { name: string; args: Record<string, string> },
    ): { decision?: string } => {
      writeFileSync(
        transcriptFile,
        [
          JSON.stringify({ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT", content: userText }),
          JSON.stringify({
            step_index: 1,
            source: "MODEL",
            type: "PLANNER_RESPONSE",
            tool_calls: [toolCall],
          }),
        ].join("\n"),
        "utf8",
      );
      const res = runStopHook(
        {
          conversationId,
          hookEventName: "Stop",
          cwd: repo,
          transcriptPath: transcriptFile,
          artifactDirectoryPath: artifactDir,
          executionNum: 1,
          terminationReason: "NO_TOOL_CALL",
          fullyIdle: true,
        },
        pluginData,
      );
      expect(res.status).toBe(0);
      return JSON.parse(res.stdout) as { decision?: string };
    };

    // 1. Read-only run_command with JSON-quoted CommandLine -> skips on dirty tree.
    expect(
      runWithTranscript("conv-agy-ro-shell", "Check status", {
        name: "run_command",
        args: { CommandLine: JSON.stringify("git status") },
      }),
    ).toEqual({});

    // 2. Artifact-only write_file with JSON-quoted Path -> skips on dirty tree.
    expect(
      runWithTranscript("conv-agy-plan", "/plan refactor", {
        name: "write_file",
        args: { Path: JSON.stringify(join(artifactDir, "plan.md")) },
      }),
    ).toEqual({});

    // 3. Shell redirection / chaining starting with a read-only command -> must block.
    expect(
      runWithTranscript("conv-agy-redir", "Write via echo", {
        name: "run_command",
        args: { CommandLine: JSON.stringify('echo "debugger;" > index.ts') },
      }).decision,
    ).toBe("continue");

    expect(
      runWithTranscript("conv-agy-chain", "Chain build", {
        name: "run_command",
        args: { CommandLine: JSON.stringify("git status && npm run build") },
      }).decision,
    ).toBe("continue");

    // 4. Real repo write_file with JSON-quoted Path -> must block.
    expect(
      runWithTranscript("conv-agy-edit", "Update index.ts", {
        name: "write_file",
        args: { Path: JSON.stringify(join(repo, "index.ts")) },
      }).decision,
    ).toBe("continue");
  });

  it("fails open cleanly on non-git dirs, corrupt stdin JSON, and unset PLUGIN_DATA", () => {
    const nonGit = createTempDir("gardener-nongit-");
    const nonGitRes = runStopHook(
      {
        conversationId: "conv-nongit",
        hookEventName: "Stop",
        cwd: nonGit,
        executionNum: 1,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
      },
      undefined,
    );
    expect(nonGitRes.status).toBe(0);
    expect(JSON.parse(nonGitRes.stdout)).toEqual({});

    const corruptRes = runStopHook("{not-valid-json", undefined);
    expect(corruptRes.status).toBe(0);
    expect(JSON.parse(corruptRes.stdout)).toEqual({});
  });

  it("honors .gardener.json enabled=false, blockOn=warn, rules, and ignore globs", () => {
    const repo = createSeededRepo();
    const pluginData = createTempDir("gardener-data-");
    writeFileSync(join(repo, "index.ts"), "debugger;\n", "utf8");
    writeFileSync(join(repo, ".gardener.json"), JSON.stringify({ enabled: false }), "utf8");

    const disabledRes = runStopHook(
      {
        conversationId: "conv-cfg-disabled",
        hookEventName: "Stop",
        cwd: repo,
        executionNum: 1,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
        lastUserInput: "Test disabled",
      },
      pluginData,
    );
    expect(disabledRes.status).toBe(0);
    expect(JSON.parse(disabledRes.stdout)).toEqual({});

    writeFileSync(join(repo, "index.ts"), "export const v = (1 as any);\n", "utf8");
    writeFileSync(join(repo, ".gardener.json"), JSON.stringify({ blockOn: "warn" }), "utf8");
    const warnBlockRes = runStopHook(
      {
        conversationId: "conv-cfg-warn",
        hookEventName: "Stop",
        cwd: repo,
        executionNum: 1,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
        lastUserInput: "Test warn block",
      },
      pluginData,
    );
    expect(warnBlockRes.status).toBe(0);
    const warnParsed = JSON.parse(warnBlockRes.stdout) as { decision?: string; reason?: string };
    expect(warnParsed.decision).toBe("continue");
    expect(warnParsed.reason).toContain("anti-cheating/unsafe-type-cast");

    mkdirSync(join(repo, "src", "generated"), { recursive: true });
    writeFileSync(join(repo, "src", "generated", "auto.ts"), "debugger;\n", "utf8");
    writeFileSync(join(repo, "index.ts"), "try { work(); } catch (e) {}\n", "utf8");
    writeFileSync(
      join(repo, ".gardener.json"),
      JSON.stringify({
        ignore: ["src/generated/**"],
        rules: { "silent-errors/empty-catch": "off" },
      }),
      "utf8",
    );
    const rulesIgnoreRes = runStopHook(
      {
        conversationId: "conv-cfg-rules",
        hookEventName: "Stop",
        cwd: repo,
        executionNum: 1,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
        lastUserInput: "Test rules and ignore",
      },
      pluginData,
    );
    expect(rulesIgnoreRes.status).toBe(0);
    expect(JSON.parse(rulesIgnoreRes.stdout)).toEqual({});
  });

  it("honors .gardener.json maxStopRetries=2 even when continuationActive is true", () => {
    const repo = createSeededRepo();
    const pluginData = createTempDir("gardener-data-");
    writeFileSync(join(repo, ".gardener.json"), JSON.stringify({ maxStopRetries: 2 }), "utf8");
    writeFileSync(join(repo, "index.ts"), "debugger;\n", "utf8");

    const base = {
      conversationId: "conv-retries-2",
      hookEventName: "Stop",
      cwd: repo,
      terminationReason: "NO_TOOL_CALL",
      fullyIdle: true,
      lastUserInput: "Fix bug",
    };

    const attempt1 = runStopHook({ ...base, executionNum: 1, continuationActive: false }, pluginData);
    expect((JSON.parse(attempt1.stdout) as { decision?: string }).decision).toBe("continue");

    // Edit file so diffHash changes, still leaving an error -> attempt 2 must still block.
    writeFileSync(join(repo, "index.ts"), "try { a(); } catch (e) {}\n", "utf8");
    const attempt2 = runStopHook({ ...base, executionNum: 2, continuationActive: true }, pluginData);
    expect((JSON.parse(attempt2.stdout) as { decision?: string }).decision).toBe("continue");

    // Edit again -> attempt 3 exceeds maxStopRetries=2, so stop is allowed.
    writeFileSync(join(repo, "index.ts"), "// @ts-ignore\nexport const x = 1;\n", "utf8");
    const attempt3 = runStopHook({ ...base, executionNum: 3, continuationActive: true }, pluginData);
    expect(JSON.parse(attempt3.stdout)).toEqual({});
  });

  it("fails open to defaults on corrupt .gardener.json and honors inline/file suppressions", () => {
    const repo = createSeededRepo();
    const pluginData = createTempDir("gardener-data-");
    writeFileSync(join(repo, ".gardener.json"), "{ invalid json", "utf8");
    writeFileSync(join(repo, "index.ts"), "debugger;\n", "utf8");

    const corruptCfgRes = runStopHook(
      {
        conversationId: "conv-corrupt-cfg",
        hookEventName: "Stop",
        cwd: repo,
        executionNum: 1,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
        lastUserInput: "Test corrupt config",
      },
      pluginData,
    );
    expect(corruptCfgRes.status).toBe(0);
    expect(corruptCfgRes.stderr).toContain("Invalid .gardener.json");
    expect((JSON.parse(corruptCfgRes.stdout) as { decision?: string }).decision).toBe("continue");

    // Inline and file suppressions allow stop cleanly.
    writeFileSync(join(repo, ".gardener.json"), "{}\n", "utf8");
    writeFileSync(
      join(repo, "index.ts"),
      [
        "// gardener-ignore-next-line anti-cheating/safety-suppression -- legacy SDK requires @ts-ignore",
        "// @ts-ignore",
        "export const x = 1;",
      ].join("\n"),
      "utf8",
    );
    writeFileSync(join(repo, "generated.ts"), "// gardener-ignore-file -- fixture\ndebugger;\n", "utf8");

    const suppressedRes = runStopHook(
      {
        conversationId: "conv-suppressed",
        hookEventName: "Stop",
        cwd: repo,
        executionNum: 1,
        terminationReason: "NO_TOOL_CALL",
        fullyIdle: true,
        lastUserInput: "Test suppressions",
      },
      pluginData,
    );
    expect(suppressedRes.status).toBe(0);
    expect(JSON.parse(suppressedRes.stdout)).toEqual({});
  });
});
