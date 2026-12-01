import type { StopHookInput, StopHookOutput, TerminationReason } from "../types.js";

const VALID_TERMINATION_REASONS: ReadonlySet<string> = new Set<TerminationReason>([
  "NO_TOOL_CALL",
  "MAX_INVOCATIONS",
  "MAX_FORCED_INVOCATIONS",
  "MAX_TOKEN_BUDGET_EXCEEDED",
  "ERROR",
  "USER_CANCELED",
  "TERMINAL_STEP_TYPE",
  "TERMINAL_CUSTOM_HOOK",
  "INJECTED_RESPONSE",
]);

export function readStdin(timeoutMs = 1000): Promise<string> {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve("");
      return;
    }

    const chunks: Buffer[] = [];
    let settled = false;

    const finish = (value: string): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      process.stdin.removeListener("data", onData);
      process.stdin.removeListener("end", onEnd);
      process.stdin.removeListener("error", onError);
      resolve(value);
    };

    const onData = (chunk: Buffer | string): void => {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    };
    const onEnd = (): void => finish(Buffer.concat(chunks).toString("utf8"));
    const onError = (): void => finish("");

    const timer = setTimeout(() => {
      process.stdin.pause();
      finish(Buffer.concat(chunks).toString("utf8"));
    }, timeoutMs);
    timer.unref();

    process.stdin.on("data", onData);
    process.stdin.on("end", onEnd);
    process.stdin.on("error", onError);
  });
}

export function parseStopHookInput(raw: string): StopHookInput | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    process.stderr.write(
      `[the-gardener] Invalid Stop hook stdin JSON (failing open): ${err instanceof Error ? err.message : String(err)}\n`,
    );
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const obj = parsed as Record<string, unknown>;
  const workspacePaths = Array.isArray(obj["workspacePaths"])
    ? obj["workspacePaths"].filter((p): p is string => typeof p === "string" && p.length > 0)
    : undefined;
  const cwd =
    typeof obj["cwd"] === "string" && obj["cwd"].length > 0
      ? obj["cwd"]
      : workspacePaths?.[0];

  if (!cwd) {
    return null;
  }

  const rawReason = typeof obj["terminationReason"] === "string" ? obj["terminationReason"] : "NO_TOOL_CALL";
  const terminationReason: TerminationReason = VALID_TERMINATION_REASONS.has(rawReason)
    ? (rawReason as TerminationReason)
    : "ERROR";

  return {
    conversationId: typeof obj["conversationId"] === "string" ? obj["conversationId"] : "unknown",
    hookEventName: "Stop",
    cwd,
    executionNum: typeof obj["executionNum"] === "number" ? obj["executionNum"] : 1,
    terminationReason,
    ...(workspacePaths !== undefined ? { workspacePaths } : {}),
    ...(typeof obj["transcriptPath"] === "string" ? { transcriptPath: obj["transcriptPath"] } : {}),
    ...(typeof obj["artifactDirectoryPath"] === "string"
      ? { artifactDirectoryPath: obj["artifactDirectoryPath"] }
      : {}),
    ...(typeof obj["modelName"] === "string" ? { modelName: obj["modelName"] } : {}),
    ...(typeof obj["lastUserInput"] === "string" ? { lastUserInput: obj["lastUserInput"] } : {}),
    ...(typeof obj["error"] === "string" ? { error: obj["error"] } : {}),
    ...(typeof obj["fullyIdle"] === "boolean" ? { fullyIdle: obj["fullyIdle"] } : {}),
    ...(typeof obj["continuationActive"] === "boolean"
      ? { continuationActive: obj["continuationActive"] }
      : {}),
  };
}

export function writeStopHookOutput(output: StopHookOutput): void {
  process.stdout.write(`${JSON.stringify(output)}\n`);
}

export async function runFailOpen(handler: () => Promise<StopHookOutput>): Promise<void> {
  try {
    const output = await handler();
    writeStopHookOutput(output);
  } catch (err) {
    process.stderr.write(
      `[the-gardener] Hook error (failing open): ${err instanceof Error ? err.message : String(err)}\n`,
    );
    writeStopHookOutput({});
  }
  process.exitCode = 0;
}
