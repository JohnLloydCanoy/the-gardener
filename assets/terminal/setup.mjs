import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderTrueColorBanner, renderUnicodeBanner } from "./render-banner.mjs";

const REPO_URL = "https://github.com/JohnLloydCanoy/the-gardener";
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const EMERALD = "\x1b[38;2;52;211;153m";
const MINT = "\x1b[38;2;110;231;183m";
const GOLD = "\x1b[38;2;232;184;75m";
const MUTED = "\x1b[38;2;148;163;184m";
const RESET = "\x1b[0m";

function supportsColor() {
  return process.stdout.isTTY && !process.env["NO_COLOR"];
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function renderProgressBar(ratio, width = 26) {
  const filled = Math.round(Math.max(0, Math.min(1, ratio)) * width);
  const bar = `${EMERALD}${"█".repeat(filled)}${MUTED}${"░".repeat(width - filled)}${RESET}`;
  const pct = `${Math.round(ratio * 100)}%`.padStart(4);
  return `${bar} ${GOLD}${pct}${RESET}`;
}

function runProcess(command, args) {
  return new Promise((resolveRun) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (d) => {
      stdout += d.toString("utf8");
    });
    child.stderr?.on("data", (d) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => resolveRun({ code: 1, stdout, stderr: err.message }));
    child.on("close", (code) => resolveRun({ code: code ?? 1, stdout, stderr }));
  });
}

async function runWithLoader(label, taskFn, startRatio, endRatio) {
  const color = supportsColor();
  if (!color) {
    process.stdout.write(`- ${label}...\n`);
    return await taskFn();
  }

  let frameIdx = 0;
  let progress = startRatio;
  const timer = setInterval(() => {
    progress = Math.min(endRatio - 0.04, progress + (endRatio - startRatio) * 0.14);
    const spin = SPINNER_FRAMES[frameIdx % SPINNER_FRAMES.length];
    frameIdx += 1;
    process.stdout.write(`\r  ${MINT}${spin}${RESET} ${renderProgressBar(progress)}  ${MUTED}${label}${RESET}   `);
  }, 80);

  try {
    const result = await taskFn();
    clearInterval(timer);
    process.stdout.write(`\r  ${EMERALD}✓${RESET} ${renderProgressBar(endRatio)}  ${MINT}${label}${RESET}   \n`);
    return result;
  } catch (err) {
    clearInterval(timer);
    process.stdout.write("\n");
    throw err;
  }
}

async function main() {
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const pkg = JSON.parse(readFileSync(resolve(rootDir, "package.json"), "utf8"));
  const version = typeof pkg.version === "string" ? pkg.version : "1.0.0";
  const isPreview = process.argv.includes("--preview");
  const isLink = process.argv.includes("--link");
  const isLocal = process.argv.includes("--local") || process.argv.includes(".");

  const banner = supportsColor() ? renderTrueColorBanner(version) : `${renderUnicodeBanner(version)}\n`;
  process.stdout.write(`\n${banner}\n`);

  if (isPreview) {
    await runWithLoader("Downloading the-gardener", () => sleep(450), 0.05, 0.45);
    await runWithLoader("Staging plugin bundle", () => sleep(350), 0.45, 0.8);
    await runWithLoader("Verifying manifest & hooks", () => sleep(300), 0.8, 1.0);
    process.stdout.write("\n");
    return;
  }

  const installArgs = isLink
    ? ["plugin", "link", rootDir]
    : ["plugin", "install", isLocal ? rootDir : REPO_URL];
  const installLabel = isLink
    ? "Linking local plugin directory"
    : isLocal
      ? "Installing local plugin bundle"
      : "Downloading & installing plugin";
  const installRes = await runWithLoader(installLabel, () => runProcess("agy", installArgs), 0.05, 0.72);
  if (installRes.code !== 0) {
    process.stderr.write(`[the-gardener] Setup failed: ${installRes.stderr.trim() || installRes.stdout.trim()}\n`);
    process.exitCode = installRes.code;
    return;
  }

  const listRes = await runWithLoader(
    "Verifying plugin registration",
    () => runProcess("agy", ["plugin", "list"]),
    0.72,
    1.0,
  );
  if (listRes.code !== 0) {
    process.stderr.write(`[the-gardener] Verification failed: ${listRes.stderr.trim()}\n`);
    process.exitCode = listRes.code;
    return;
  }
  process.stdout.write("\n");
}

main().catch((err) => {
  process.stderr.write(`[the-gardener] Unexpected setup error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
