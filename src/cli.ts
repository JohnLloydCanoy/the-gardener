import { readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config/loader.js";
import { resolveRepoRoot } from "./git/diff.js";
import { runFailOpen } from "./hooks/io.js";
import { handleStopHookFromStdin, runScan } from "./hooks/stop.js";
import { renderGardenerBanner } from "./report/banner.js";
import { formatCheckReportJson, formatCheckReportText } from "./report/formatter.js";

declare const __GARDENER_VERSION__: string | undefined;

type CheckFormat = "text" | "json";

type ParsedCheckArgs =
  | { ok: true; help: true }
  | { ok: true; help: false; cwd: string; format: CheckFormat; ci: boolean }
  | { ok: false; error: string };

function getVersion(): string {
  if (typeof __GARDENER_VERSION__ === "string" && __GARDENER_VERSION__.length > 0) {
    return __GARDENER_VERSION__;
  }
  try {
    const pkgPath = resolve(dirname(fileURLToPath(import.meta.url)), "../package.json");
    const parsed = JSON.parse(readFileSync(pkgPath, "utf8")) as { version?: unknown };
    if (typeof parsed.version === "string" && parsed.version.length > 0) {
      return parsed.version;
    }
  } catch {
    // Expected only if running unbundled outside the package directory.
  }
  return "0.0.0";
}

function getUsageText(): string {
  return [
    "The Gardener — AI diff quality gate",
    "",
    "Usage:",
    "  gardener check [--cwd <dir>] [--format text|json] [--ci]",
    "  gardener banner [--plain]",
    "  gardener --hook stop",
    "  gardener --version | -v",
    "  gardener --help | -h",
    "",
    "Options for `check`:",
    "  --cwd <dir>          Repository directory to scan (default: current directory)",
    "  --format text|json   Output format (default: text)",
    "  --ci                 Exit with code 1 when blocking issues are found",
    "  -h, --help           Show this help message",
    "",
  ].join("\n");
}

function parseFormatValue(val: string): CheckFormat | null {
  return val === "text" || val === "json" ? val : null;
}

function readOptionValue(
  arg: string,
  args: readonly string[],
  index: number,
  flag: string,
): { value: string; advance: number } | null {
  const prefix = `${flag}=`;
  if (arg.startsWith(prefix)) {
    const val = arg.slice(prefix.length);
    return val.length > 0 ? { value: val, advance: 0 } : null;
  }
  const next = args[index + 1];
  return next && !next.startsWith("-") ? { value: next, advance: 1 } : null;
}

function validateDirectory(cwd: string): { ok: true; path: string } | { ok: false; error: string } {
  const resolvedCwd = resolve(cwd);
  try {
    if (!statSync(resolvedCwd).isDirectory()) {
      return { ok: false, error: `Not a directory: ${cwd}` };
    }
  } catch {
    // Expected when the user supplies a non-existent --cwd path.
    return { ok: false, error: `Directory not found: ${cwd}` };
  }
  return { ok: true, path: resolvedCwd };
}

function parseCheckArgs(args: readonly string[]): ParsedCheckArgs {
  let cwd = process.cwd();
  let format: CheckFormat = "text";
  let ci = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (arg === "-h" || arg === "--help") {
      return { ok: true, help: true };
    }
    if (arg === "--ci") {
      ci = true;
      continue;
    }
    if (arg === "--cwd" || arg.startsWith("--cwd=")) {
      const opt = readOptionValue(arg, args, i, "--cwd");
      if (!opt) {
        return { ok: false, error: "Missing value for --cwd" };
      }
      cwd = opt.value;
      i += opt.advance;
      continue;
    }
    if (arg === "--format" || arg.startsWith("--format=")) {
      const opt = readOptionValue(arg, args, i, "--format");
      if (!opt) {
        return { ok: false, error: "Missing value for --format" };
      }
      const parsedFmt = parseFormatValue(opt.value);
      if (!parsedFmt) {
        return {
          ok: false,
          error: `Invalid --format value "${opt.value}" (expected "text" or "json")`,
        };
      }
      format = parsedFmt;
      i += opt.advance;
      continue;
    }
    return {
      ok: false,
      error: arg.startsWith("-") ? `Unknown option: ${arg}` : `Unexpected argument: ${arg}`,
    };
  }

  const dir = validateDirectory(cwd);
  if (!dir.ok) {
    return dir;
  }
  return { ok: true, help: false, cwd: dir.path, format, ci };
}

function handleCheck(args: readonly string[]): void {
  const parsed = parseCheckArgs(args);
  if (!parsed.ok) {
    process.stderr.write(`[the-gardener] ${parsed.error}\nRun with --help for usage.\n`);
    process.exitCode = 2;
    return;
  }
  if (parsed.help) {
    process.stdout.write(getUsageText());
    return;
  }

  const rootRes = resolveRepoRoot(parsed.cwd);
  const knownRepoRoot = rootRes.ok ? rootRes.repoRoot : undefined;
  const config = loadConfig(parsed.cwd, knownRepoRoot);
  const report = runScan(parsed.cwd, config, knownRepoRoot);
  const output = parsed.format === "json" ? formatCheckReportJson(report) : formatCheckReportText(report);
  if (parsed.format === "text" && process.stdout.isTTY && !process.env["NO_COLOR"]) {
    process.stdout.write(`\n${renderGardenerBanner(getVersion(), true)}\n`);
  }
  process.stdout.write(output);

  if (parsed.ci) {
    const blockingCount = config.blockOn === "warn" ? report.findings.length : report.errorCount;
    if (blockingCount > 0) {
      process.exitCode = 1;
    }
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const first = args[0];

  if (first === "--hook") {
    if (args[1] === "stop") {
      await runFailOpen(() => handleStopHookFromStdin());
      return;
    }
    process.stdout.write("{}\n");
    return;
  }

  if (first === undefined) {
    process.stderr.write(getUsageText());
    process.exitCode = 2;
    return;
  }

  if (first === "--help" || first === "-h") {
    process.stdout.write(getUsageText());
    return;
  }

  if (first === "--version" || first === "-v") {
    process.stdout.write(`${getVersion()}\n`);
    return;
  }

  if (first === "check") {
    handleCheck(args.slice(1));
    return;
  }

  if (first === "banner") {
    const plain = args.includes("--plain") || Boolean(process.env["NO_COLOR"]);
    process.stdout.write(renderGardenerBanner(getVersion(), !plain));
    return;
  }

  process.stderr.write(`[the-gardener] Unknown command: ${first}\n${getUsageText()}`);
  process.exitCode = 2;
}

main().catch((err) => {
  process.stderr.write(
    `[the-gardener] Unexpected error (failing open): ${err instanceof Error ? err.message : String(err)}\n`,
  );
  if (process.argv.includes("--hook")) {
    process.stdout.write("{}\n");
    process.exitCode = 0;
  } else {
    process.exitCode = 1;
  }
});
