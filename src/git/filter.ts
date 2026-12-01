import { lstatSync, readFileSync } from "node:fs";

export const DEFAULT_IGNORE_GLOBS: readonly string[] = [
  "package-lock.json",
  "**/package-lock.json",
  "yarn.lock",
  "**/yarn.lock",
  "pnpm-lock.yaml",
  "**/pnpm-lock.yaml",
  "bun.lockb",
  "**/bun.lockb",
  "poetry.lock",
  "**/poetry.lock",
  "Cargo.lock",
  "**/Cargo.lock",
  "go.sum",
  "**/go.sum",
  "node_modules/**",
  "**/node_modules/**",
  "dist/**",
  "build/**",
  ".next/**",
  "out/**",
  "coverage/**",
  "vendor/**",
  "**/vendor/**",
  "__pycache__/**",
  "**/__pycache__/**",
  ".venv/**",
  "**/.venv/**",
  "**/*.min.*",
  "**/*.bundle.*",
  "**/*.generated.*",
  "**/*.d.ts",
  "**/*.snap",
];

export function normalizePosixPath(filePath: string): string {
  return filePath
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/\/{2,}/g, "/");
}

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function globToRegExp(glob: string): RegExp {
  const normalized = normalizePosixPath(glob.trim());
  let pattern = "^";
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized.charAt(i);
    if (ch === "*") {
      if (normalized.charAt(i + 1) === "*") {
        if (normalized.charAt(i + 2) === "/") {
          pattern += "(?:.*/)?";
          i += 3;
          continue;
        }
        pattern += ".*";
        i += 2;
        continue;
      }
      pattern += "[^/]*";
      i += 1;
      continue;
    }

    if (ch === "?") {
      pattern += "[^/]";
      i += 1;
      continue;
    }

    if (ch === "/" && normalized.slice(i, i + 3) === "/**" && i + 3 === normalized.length) {
      pattern += "(?:/.*)?";
      i += 3;
      continue;
    }

    pattern += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    i += 1;
  }

  pattern += "$";
  return new RegExp(pattern);
}

const DEFAULT_IGNORE_REGEXES: readonly RegExp[] = DEFAULT_IGNORE_GLOBS.map(globToRegExp);

export function isIgnoredPath(posixPath: string, extraGlobs: readonly string[] = []): boolean {
  const normalized = normalizePosixPath(posixPath);
  if (DEFAULT_IGNORE_REGEXES.some((re) => re.test(normalized))) {
    return true;
  }
  return extraGlobs.some((glob) => glob.trim().length > 0 && globToRegExp(glob).test(normalized));
}

export type SafeFileReadResult =
  | { ok: true; content: string }
  | { ok: false; reason: "missing" | "symlink" | "not-file" | "too-large" | "binary" | "io-error" };

export function readSafeTextFile(absolutePath: string, maxFileSizeKb: number): SafeFileReadResult {
  let stats;
  try {
    stats = lstatSync(absolutePath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return { ok: false, reason: code === "ENOENT" ? "missing" : "io-error" };
  }

  if (stats.isSymbolicLink()) {
    return { ok: false, reason: "symlink" };
  }
  if (!stats.isFile()) {
    return { ok: false, reason: "not-file" };
  }
  if (stats.size > maxFileSizeKb * 1024) {
    return { ok: false, reason: "too-large" };
  }

  try {
    const buf = readFileSync(absolutePath);
    const probeLen = Math.min(buf.length, 8192);
    if (buf.subarray(0, probeLen).includes(0x00)) {
      return { ok: false, reason: "binary" };
    }
    return { ok: true, content: normalizeLineEndings(buf.toString("utf8")) };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return { ok: false, reason: code === "ENOENT" ? "missing" : "io-error" };
  }
}

const TEST_FILE_RE =
  /(?:^|\/)(?:tests?|__tests__|__mocks__)\/|\.(?:test|spec)\.[^/]+$|(?:^|\/)test_[^/]+\.py$|_test\.go$/i;
const CLI_OR_SCRIPT_RE = /(?:^|\/)(?:bin|scripts)\/|(?:^|\/)cli\.[^/]+$/i;
const DOC_OR_MD_RE = /\.(?:md|mdx|markdown|rst|txt|adoc)$|(?:^|\/)docs?\//i;

export function isTestFile(posixPath: string): boolean {
  return TEST_FILE_RE.test(normalizePosixPath(posixPath));
}

export function isCliOrScriptFile(posixPath: string): boolean {
  return CLI_OR_SCRIPT_RE.test(normalizePosixPath(posixPath));
}

export function isDocOrMarkdownFile(posixPath: string): boolean {
  return DOC_OR_MD_RE.test(normalizePosixPath(posixPath));
}
