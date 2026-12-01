# The Gardener — Technical Blueprint (`plan-v1.md`)

> **Status:** Approved v1.0 — Ready for Implementation  
> **Target Platform:** Antigravity (`agy` CLI, Antigravity App, Antigravity IDE, IDE Extensions)  
> **Repository:** `https://github.com/JohnLloydCanoy/gardener`  
> **Runtime Requirement:** Node.js `>= 20` (verified on Node `v24.18.0`, Windows / macOS / Linux) + `git`

---

## 1. Name, Identity & Description

### Plugin Identity

| Field | Value | Notes |
| :--- | :--- | :--- |
| **Canonical Slug (`name`)** | `gardener` | Lowercase `kebab-case`, matches `^[a-z0-9]+(-[a-z0-9]+)*$`. Used as CLI identifier (`agy plugin enable gardener`), install folder (`~/.gemini/config/plugins/gardener`), and `config.json` key. |
| **Display Name (`displayName`)** | `The Gardener` | Clean brand title shown in Marketplace cards and plugin lists (no `"Plugin"` suffix, no `"Antigravity"`/`"Gemini"` prefix per Marketplace naming rules). |
| **Tagline** | *Anchor codebase quality. Catch AI code issues and bugs before they ship.* | Short positioning statement for README & Marketplace. |
| **Description (`description`)** | `Prunes bloated AI diffs, over-engineered boilerplate, dead code, and silent errors automatically in every Antigravity session.` | 126 characters (within the recommended 120–160 character Marketplace sweet spot). |
| **Version (`version`)** | `1.0.0` | SemVer `MAJOR.MINOR.PATCH`; kept in strict lockstep with `package.json`. |
| **Repository (`repository`)** | `https://github.com/JohnLloydCanoy/gardener` | String URL (required string type per official plugin JSON schema). |
| **License (`license`)** | `MIT` | Standard permissive SPDX identifier. |
| **Target Surfaces** | Antigravity CLI (`agy`), Antigravity App, Antigravity IDE, IDE Extensions | All surfaces share `~/.gemini/config/plugins/` and `hooks.json` / `rules/` / `skills/`. |

### Official `plugin.json` Manifest

Validated against `https://antigravity.google/schemas/v1/plugin.json` (`additionalProperties: false`) and `agy plugin validate --strict`:

```json
{
  "$schema": "https://antigravity.google/schemas/v1/plugin.json",
  "name": "gardener",
  "displayName": "The Gardener",
  "version": "1.0.0",
  "description": "Prunes bloated AI diffs, over-engineered boilerplate, dead code, and silent errors automatically in every Antigravity session.",
  "logo": "assets/logo.svg",
  "suggestedPrompts": [
    "Review my current git diff for dead code, silent errors, and bloat",
    "Prune any unnecessary wrappers or unused helpers in my uncommitted changes",
    "Audit src/ for over-engineered abstractions and swallowed errors"
  ],
  "author": {
    "name": "John Lloyd Canoy",
    "url": "https://github.com/JohnLloydCanoy"
  },
  "homepage": "https://github.com/JohnLloydCanoy/gardener#readme",
  "repository": "https://github.com/JohnLloydCanoy/gardener",
  "license": "MIT",
  "keywords": [
    "code-quality",
    "static-analysis",
    "diff-review",
    "dead-code",
    "clean-code",
    "refactoring"
  ]
}
```

### What The Gardener Solves (4 Common AI Code Issues)

AI coding agents optimize for *getting a task working*, often across multi-turn retries. Left unchecked, this leaves behind four predictable failure modes:

| Issue Category | Concrete Examples | How The Gardener Defends Against It |
| :--- | :--- | :--- |
| **1. Dead Code** | Orphaned helper functions, unused variables, and leftover imports abandoned after retry loops. | Always-on rules discourage leftover code; AST diff engine flags newly-added unused imports/private symbols before the agent finishes. |
| **2. Silent Errors** | Empty `catch (e) {}` / `except: pass` blocks, or catches silently returning `null`/`[]`/`false` without logging or rethrowing. | Rules enforce explicit error handling; AST engine blocks silent error swallowing in new/modified catch blocks. |
| **3. Over-Engineered Boilerplate** | Single-use non-exported interfaces/types and pass-through wrapper functions/classes that add indirection without value. | Rules prefer direct, idiomatic code; AST engine flags single-use private abstractions and trivial wrappers introduced in the diff. |
| **4. Bloated Diffs** | Oversized newly-added functions, stray `console.log`/`print()`/`debugger` statements, and chatty comment narration churn. | Rules enforce minimal, scoped diffs; diff engine flags bloat signals on added lines only. |

### Explicit Non-Goals (What The Gardener Does *Not* Replace)

The Gardener is an **AI-diff hygiene layer**, not a replacement for your existing toolchain:
- **Not a formatter:** Does not replace Prettier, Biome, `gofmt`, or `ruff format`.
- **Not a full type-checker or compiler:** Does not replace `tsc`, `mypy`, `pyright`, or `cargo check`.
- **Not a style/security linter:** Does not duplicate hundreds of ESLint/Ruff/Semgrep rules. It focuses exclusively on *high-signal AI-generated bugs and code issues* scoped to the current diff so it stays fast (`<150ms`) and quiet.
- **Not a legacy code policer on every turn:** Automatic `Stop` hook checks **never** flag untouched pre-existing lines (use `/gardener-audit` explicitly when cleaning legacy folders).

---

## 2. Approved v1.0 Design Decisions

> [!IMPORTANT]
> The following 6 architectural choices are locked in as the baseline for v1.0 implementation.

1. **Distribution Layout — Repo Root as Plugin Root + Committed `dist/`**
   - `agy plugin install https://github.com/JohnLloydCanoy/gardener` clones the repository directly into `~/.gemini/config/plugins/gardener` without running `npm install` or `npm run build`.
   - **Decision:** Keep the repository root as `<plugin-root>` and commit the compiled `dist/gardener.mjs` + `dist/wasm/*.wasm` on `main`, enforced by a CI freshness check (`git diff --exit-code dist/`).

2. **v1.0 AST Parser & Language Scope**
   - **Decision:** **`web-tree-sitter` (WASM) with lazy-loaded side-by-side `dist/wasm/` grammars** supporting **TypeScript, TSX, JavaScript, JSX, and Python** out of the box (plus language-agnostic `diff-bloat/*` rules for all other languages). Total `dist/` footprint is ~3.2 MB, and only grammars matching files in the active `git diff` are loaded at runtime (~30–80ms).

3. **Default `Stop` Hook Blocking Severity**
   - **Decision:** **Block (`decision: "continue"`) only on `error`-severity issues** (`silent-errors/empty-catch`, `dead-code/unused-import`, `dead-code/unused-symbol`, `diff-bloat/stray-debug-log` in non-CLI/test files). Higher-subjectivity heuristics (`over-engineering/*`, `diff-bloat/oversized-function`, `diff-bloat/excessive-comment-churn`, `silent-errors/swallowed-error`) default to `warn` and can be upgraded to blocking via `"blockOn": "warn"` in `.gardener.json`.

4. **Cleanup of Existing Placeholder Files**
   - **Decision:**
     - **Delete** empty `hook.json` (typo) -> create `hooks.json` (Antigravity strictly requires plural `hooks.json` at plugin root).
     - **Delete** empty `skills/the-gardener/SKILL.md` -> replace with the 3 focused skills (`skills/gardener-review/SKILL.md`, `skills/gardener-prune/SKILL.md`, `skills/gardener-audit/SKILL.md`).
     - Set `disable-model-invocation: true` on `gardener-prune` so the agent only auto-modifies code when the user explicitly runs `/gardener-prune` (while `gardener-review` and `gardener-audit` remain model-invocable).

5. **Built-in Update Notifier (Lazy `/gardener-review` Footer)**
   - **Decision:** v1.0 ships **no startup hook**—all lifecycle hooks (`Stop`) run 100% offline with `0ms` startup overhead. Instead, an optional, opt-outable (`"checkUpdates": false` / `GARDENER_NO_UPDATE_CHECK=1`) 24-hour cached GitHub Releases check runs lazily only when the user invokes `/gardener-review`, appending a plain-text footer line to the Review Report when a newer SemVer release is available.

6. **Author Attribution & License**
   - **Decision:** `author: { "name": "John Lloyd Canoy", "url": "https://github.com/JohnLloydCanoy" }` and `MIT` license.

---

## 3. Detailed File Structure

### Annotated Repository Tree

Legend: `[NEW]` create file | `[MODIFY]` update existing file | `[DELETE]` remove placeholder/typo

```text
gardener/                                      # Repository root == <plugin-root>
├── plan-v1.md                         [KEEP]   # This technical blueprint
├── plugin.json                        [MODIFY] # Antigravity plugin manifest (replaces empty file)
├── hooks.json                         [NEW]    # Lifecycle hook: Stop only
├── hook.json                          [DELETE] # Typo placeholder (ignored by Antigravity)
├── README.md                          [MODIFY] # Marketplace Overview & GitHub landing page
├── how-to-use.md                      [MODIFY] # Daily workflows, config, update & troubleshooting guide
├── CHANGELOG.md                       [NEW]    # SemVer release history (Keep a Changelog format)
├── CONTRIBUTING.md                    [NEW]    # Contributor guide (NEVER name this root AGENTS.md!)
├── LICENSE                            [NEW]    # MIT License text
├── package.json                       [NEW]    # Build/test scripts, devDeps (esbuild, vitest, zod, tree-sitter)
├── package-lock.json                  [NEW]    # Deterministic lockfile
├── tsconfig.json                      [NEW]    # Strict TypeScript compiler config (ESM, NodeNext)
├── vitest.config.ts                   [NEW]    # Vitest test runner config
├── .gitignore                         [NEW]    # Ignores node_modules/, coverage/, *.log (tracks dist/)
│
├── assets/
│   └── logo.svg                       [NEW]    # 1:1 square SVG (>=128x128 viewBox, ~10% padding, light+dark safe)
│
├── schemas/
│   └── gardener.schema.json           [NEW]    # JSON Schema for project-level .gardener.json IDE autocomplete
│
├── rules/
│   └── AGENTS.md                      [MODIFY] # Always-on coding & minimalism rules (~2 KB, replaces empty file)
│
├── skills/
│   ├── the-gardener/                  [DELETE] # Remove unused placeholder folder + empty SKILL.md
│   ├── gardener-review/
│   │   └── SKILL.md                   [NEW]    # /gardener-review — read-only diff Review Report
│   ├── gardener-prune/
│   │   └── SKILL.md                   [NEW]    # /gardener-prune — review + guided/auto cleanup of current diff
│   └── gardener-audit/
│       └── SKILL.md                   [NEW]    # /gardener-audit — audit existing file/directory beyond diff
│
├── src/                               [NEW]    # TypeScript analyzer & hook engine source
│   ├── cli.ts                         [NEW]    # Entry point: CLI subcommands + --hook stop
│   ├── types.ts                       [NEW]    # Shared Finding, Severity, DiffFile, HookPayload types
│   ├── config/
│   │   ├── schema.ts                  [NEW]    # Zod schema for .gardener.json + schemaVersion migration
│   │   └── loader.ts                  [NEW]    # Discovers & merges .gardener.json from workspace root
│   ├── git/
│   │   ├── diff.ts                    [NEW]    # Safe execFileSync git diff (staged + unstaged + untracked)
│   │   ├── parser.ts                  [NEW]    # Unified diff parser -> added/modified line ranges per file
│   │   └── filter.ts                  [NEW]    # Ignores binaries, lockfiles, generated dirs, oversized files
│   ├── parser/
│   │   ├── registry.ts                [NEW]    # Maps file extensions -> LanguageAdapter + lazy WASM loader
│   │   ├── tree-sitter.ts             [NEW]    # web-tree-sitter init + locateFile via import.meta.url
│   │   ├── types.ts                   [NEW]    # Normalized SymbolTable (imports, decls, refs, catches, funcs)
│   │   └── adapters/
│   │       ├── typescript.ts          [NEW]    # TS / TSX / JS / JSX AST extractor
│   │       ├── python.ts              [NEW]    # Python AST extractor
│   │       └── generic.ts             [NEW]    # Fallback line-based adapter for unsupported languages
│   ├── rules/
│   │   ├── index.ts                   [NEW]    # Rule registry, severity resolution & execution orchestrator
│   │   ├── suppressions.ts            [NEW]    # Parses gardener-ignore-next-line & gardener-ignore-file
│   │   ├── dead-code.ts               [NEW]    # dead-code/unused-import, dead-code/unused-symbol
│   │   ├── silent-errors.ts           [NEW]    # silent-errors/empty-catch, silent-errors/swallowed-error
│   │   ├── over-engineering.ts        [NEW]    # over-engineering/single-use-type, pass-through-wrapper
│   │   └── diff-bloat.ts              [NEW]    # diff-bloat/oversized-function, stray-debug-log, comment-churn
│   ├── hooks/
│   │   ├── io.ts                      [NEW]    # Stdin JSON reader, stdout JSON writer, fail-open wrapper
│   │   └── stop.ts                    [NEW]    # Stop hook handler + infinite-loop & diff-hash guard
│   ├── update/
│   │   ├── checker.ts                 [NEW]    # SemVer check & PLUGIN_DATA cache (invoked lazily by `review` / `/gardener-review`, never in hooks)
│   │   └── semver.ts                  [NEW]    # Zero-dep SemVer comparator (invoked lazily by `review` / `/gardener-review`)
│   └── report/
│       └── formatter.ts               [NEW]    # Human-readable Review Report + machine-readable JSON output
│
├── scripts/
│   ├── build.mjs                      [NEW]    # esbuild bundler -> dist/gardener.mjs + copies dist/wasm/*.wasm
│   └── check-version-sync.mjs         [NEW]    # Verifies package.json version === plugin.json version
│
├── dist/                              [NEW]    # Committed zero-build runtime artifacts (NO node_modules needed)
│   ├── gardener.mjs                   [NEW]    # Single-file ESM bundle (Node >=20 built-ins only)
│   └── wasm/                          [NEW]    # Prebuilt tree-sitter runtime & language grammars
│       ├── tree-sitter.wasm
│       ├── tree-sitter-typescript.wasm
│       ├── tree-sitter-tsx.wasm
│       ├── tree-sitter-javascript.wasm
│       └── tree-sitter-python.wasm
│
├── tests/                             [NEW]    # Automated test suite (Vitest)
│   ├── unit/
│   │   ├── diff-parser.test.ts        [NEW]    # Unified diff line-mapping & untracked file tests
│   │   ├── config-loader.test.ts      [NEW]    # .gardener.json defaults, overrides & migration tests
│   │   ├── suppressions.test.ts       [NEW]    # Inline & file-level ignore directive tests
│   │   ├── update-checker.test.ts     [NEW]    # SemVer comparison & PLUGIN_DATA cache TTL tests
│   │   └── rules/
│   │       ├── dead-code.test.ts      [NEW]
│   │       ├── silent-errors.test.ts  [NEW]
│   │       ├── over-engineering.test.ts [NEW]
│   │       └── diff-bloat.test.ts     [NEW]
│   ├── integration/
│   │   ├── stop-hook.test.ts          [NEW]    # Spawns dist/gardener.mjs with Stop stdin JSON in temp git repo
│   │   └── cli-commands.test.ts       [NEW]    # Tests review & audit commands across TS/JS/Python fixtures
│   └── fixtures/                      [NEW]    # Small clean vs buggy TS/JS/Python sample files
│
└── .github/
    └── workflows/
        ├── ci.yml                     [NEW]    # Typecheck, unit/integration tests, dist freshness, schema check
        └── release.yml                [NEW]    # Tag validation + GitHub Release creation on v*.*.* tags
```

### `agy plugin validate --strict` Pitfalls to Avoid

Antigravity's plugin validator inspects the plugin root using the exact runtime loader. Avoid these real pitfalls:

| Pitfall | Why It Fails or Warns | How This Blueprint Prevents It |
| :--- | :--- | :--- |
| **`hook.json` or `hooks/hooks.json`** | Native plugins strictly load `<plugin-root>/hooks.json`. `hooks/hooks.json` emits a warning and is ignored; `hook.json` is silently ignored. | Delete `hook.json`; place hooks at `<plugin-root>/hooks.json`. |
| **Root `AGENTS.md` or `GEMINI.md`** | Antigravity loads plugin rules **only** from `rules/`. A root `AGENTS.md` triggers a validation warning. | Put plugin rules in `rules/AGENTS.md` and contributor docs in `CONTRIBUTING.md`. |
| **Skill folder name mismatch** | `agy plugin validate` requires `skills/<name>/SKILL.md` frontmatter `name` to match `<name>` identically. | `gardener-review`, `gardener-prune`, `gardener-audit` match both folder and frontmatter. |
| **`repository` as object in `plugin.json`** | The official `$schema` defines `"repository": { "type": "string" }` with `additionalProperties: false`. Passing `{ "type": "git", "url": "..." }` fails schema validation. | Use plain HTTPS string `"https://github.com/JohnLloydCanoy/gardener"`. |
| **Missing/external `logo` path** | Marketplace requires a bundled local 1:1 square icon (`>=128x128px`, light/dark legible). External URLs or missing paths warn. | Bundle `assets/logo.svg` locally and reference `"logo": "assets/logo.svg"`. |
| **Directory name vs `config.json` key** | Antigravity keys enable/disable state in `~/.gemini/config/config.json` by the plugin's **directory name** (e.g., `gardener`), not `displayName`. | Local repo workspace is `the-gardener`, but installing via `agy plugin install` stages it under `gardener`. Team manual installs must copy into `.agents/plugins/gardener/`. |

---

## 4. How to Download & Install (All Paths)

### Prerequisites

- **Antigravity** (`agy` CLI, Antigravity App, or Antigravity IDE)
- **Node.js `>= 20.0.0`** available on `PATH` (`node --version`)
- **Git `>= 2.20`** available on `PATH` (`git --version`) — if a workspace is not a Git repository, The Gardener fails open and skips diff checks cleanly.

### Path A: Direct from GitHub (Primary v1.0 Channel)

Install globally into `~/.gemini/config/plugins/gardener` from any terminal:

```bash
agy plugin install https://github.com/JohnLloydCanoy/gardener
```

**Why this works with zero build step:**  
When `agy plugin install <github-url>` runs, Antigravity clones and stages the repository into `~/.gemini/config/plugins/gardener` without running `npm install` or build scripts. Because The Gardener commits its self-contained `dist/gardener.mjs` and `dist/wasm/*.wasm` binaries directly in the repository (with zero `node_modules` imports), the plugin works immediately after install on Windows, macOS, and Linux.

### Path B: Antigravity Marketplace (Post-v1.0 Partner Submission)

Once v1.0 is stable and validated via `agy plugin validate --strict .`, submit the plugin through the Antigravity Marketplace Partner Intake Form for listing in `antigravity-plugins-partners`. Once approved, users can install via:

- **CLI (shell):**
  ```bash
  agy plugin install gardener@antigravity-plugins-partners
  ```
- **CLI (interactive session):**
  ```text
  /plugin install gardener@antigravity-plugins-partners
  ```
- **Antigravity App:** Open **Customizations > Marketplace**, search **The Gardener**, and click **Add** (automatically syncs to the CLI's **Installed** tab).
- **One-click Deep Link (for README / docs):**
  ```text
  antigravity://customizations/marketplaces/antigravity-plugins-partners/plugins/gardener
  ```

### Path C: Team / Project-Scoped Install (Shared via Git)

Teams can enforce The Gardener automatically for every developer who clones their project without requiring global setup:

**Option C1 — Vendored inside `.agents/plugins/`:**
1. Copy or submodule the repository into `.agents/plugins/gardener/` (folder name **must** be `gardener` so `config.json` overrides align consistently):
   ```bash
   git submodule add https://github.com/JohnLloydCanoy/gardener.git .agents/plugins/gardener
   ```
2. Commit `.gitmodules` and `.agents/plugins/gardener`. Antigravity automatically discovers `.agents/plugins/gardener/` for any session inside the repo.

**Option C2 — Registered via `.agents/plugins.json`:**  
If your team keeps shared tooling under a custom directory (e.g., `tools/antigravity-plugins/gardener/`), commit `.agents/plugins.json`:

```json
{
  "entries": [
    {
      "path": "tools/antigravity-plugins",
      "include_only": ["gardener"]
    }
  ]
}
```

### Path D: Local Development / Contributor Install

```bash
git clone https://github.com/JohnLloydCanoy/gardener.git
cd gardener
npm install
npm run build
agy plugin validate --strict .
agy plugin install .
```

### Verification & Lifecycle Management

```bash
# Verify plugin manifest, rules, hooks, and skills
agy plugin validate --strict .

# Confirm installation and inspect discovered components
agy plugin list
agy plugin list --json

# Temporarily pause or resume The Gardener (updates ~/.gemini/config/config.json)
agy plugin disable gardener
agy plugin enable gardener

# Uninstall cleanly
agy plugin uninstall gardener
```

*(Users can also toggle or uninstall inside an interactive CLI session via `/plugin`, or in the Antigravity App under **Customizations > Installed**.)*

---

## 5. How It Works (End-to-End Architecture & Lifecycle)

### 3-Layer Defense Overview

```mermaid
flowchart TD
    UserTask["User sends coding task in agy CLI / App / IDE"] --> Layer1["Layer 1: Prevention (rules/AGENTS.md always-on rules)"]
    Layer1 --> AgentWork["Agent writes and edits code in workspace"]
    AgentWork --> FinishAttempt["Agent finishes turn (NO_TOOL_CALL)"]
    FinishAttempt --> Layer2["Layer 2: Automatic Gate (Stop Hook -> node ./dist/gardener.mjs --hook stop)"]
    Layer2 --> LoopGuard{"Loop / Safety Guard: continuationActive or non-NO_TOOL_CALL?"}
    LoopGuard -- "Yes (skip to prevent loop)" --> AllowStop["Output {} -> Agent completes turn"]
    LoopGuard -- "No (run diff scan)" --> DiffEngine["Git Diff + Lazy WASM AST Analyzer (under 150ms)"]
    DiffEngine --> ErrorCheck{"Any error-severity issues in changed lines?"}
    ErrorCheck -- "No (clean or warn-only)" --> AllowStop
    ErrorCheck -- "Yes (issues found)" --> BlockStop["Output decision: continue + Review Report"]
    BlockStop --> SelfPrune["Agent fixes its own code issues and finishes turn"]
    SelfPrune --> Layer2

    UserManual["User runs /gardener-review, /gardener-prune, or /gardener-audit"] --> Layer3["Layer 3: On-Demand Skills (skills/*/SKILL.md)"]
    Layer3 --> DiffEngine
```

---

### Layer 1: Prevention (`rules/AGENTS.md`)

`rules/AGENTS.md` is automatically injected as an always-on rule whenever the plugin is enabled.

- **Context Budget Discipline:** Antigravity enforces a **24 KB per-file cap** and a **20,000-token aggregate budget** across all always-on rules (`defaultRulesBudget`). Over-budget rules get demoted to file-path pointers.
- **Target Size:** Keep `rules/AGENTS.md` strictly under **2.2 KB (~500 tokens)**—dense, imperative, zero fluff, zero duplication of basic coding knowledge.

**Concrete `rules/AGENTS.md` Blueprint:**

```markdown
# The Gardener — Minimalism & Hygiene Guardrails

Apply these engineering constraints to every code edit:

## 1. Keep Diffs Tight & Scoped
- Change only lines strictly required by the user's request. Do not reformat, rename, or reorganize untouched code.
- Keep new functions focused and concise (prefer <= 60 lines). Extract only when a cohesive boundary genuinely improves readability.
- Remove stray debug prints (`console.log`, `console.debug`, `print()`, `debugger`, `breakpoint()`) before finishing unless logging is part of the task.
- Avoid narrating obvious code with redundant comments; document *why*, not *what*.

## 2. Eliminate Dead Code Immediately
- Before finishing a task—especially after multi-turn retries—remove any unused imports, abandoned helper functions, temporary variables, or unreachable branches you introduced.

## 3. Never Swallow Errors Silently
- Never leave an empty `catch` / `except` block.
- Do not catch an error and silently return a default (`null`, `undefined`, `false`, `[]`, `{}`) unless explicitly requested; either propagate the error, wrap and rethrow with context, or log/handle it explicitly with a clear justification comment.

## 4. Reject Premature Abstractions
- Do not introduce single-use interfaces, single-use type wrappers, factory classes, or pass-through wrapper functions when a direct call or inline type is clearer.
- Prefer reusing existing utilities and patterns already present in the repository.

## 5. Fix Flagged Issues Responsibly
- If The Gardener's `Stop` hook flags issues in your diff, fix genuine bugs and dead code directly. Only add an inline suppression (`// gardener-ignore-next-line <rule-id>` or `# gardener-ignore-next-line <rule-id>`) when the pattern is genuinely intentional, with a brief reason.
```

---

### Layer 2: Automatic Gate (`hooks.json`)

#### Exact `hooks.json` Specification

```json
{
  "gardener": {
    "enabled": true,
    "Stop": [
      {
        "type": "command",
        "command": "node ./dist/gardener.mjs --hook stop",
        "timeout": 10
      }
    ]
  }
}
```

#### Critical Cross-Platform & Antigravity Contract Details

1. **Flat Array Structure:** Per Antigravity's `hooks.json` spec, `Stop` MUST be a flat array of handler objects (do **not** wrap it in `{ "matcher": ..., "hooks": [...] }`, which is only for `PreToolUse`/`PostToolUse`).
2. **Windows (`cmd /c`) + Unix (`sh -c`) Portability:**
   - Antigravity runs hook commands via `cmd /c` on Windows and `sh -c` on macOS/Linux.
   - Invoking `node ./dist/gardener.mjs --hook stop` uses **zero** shell-specific syntax (no single quotes, no `$VAR` vs `%VAR%`, no `chmod +x` reliance).
   - Inside Node.js, read `process.env.PLUGIN_ROOT` and `process.env.PLUGIN_DATA` directly.
3. **`process.cwd()` vs `stdin.cwd` (Crucial Gotcha!):**
   - Antigravity sets the hook process's OS working directory (`process.cwd()`) to `<plugin-root>` (so `./dist/gardener.mjs` resolves reliably).
   - The **user's project workspace** is passed inside the `stdin` camelCase JSON payload as `input.cwd` (fallback: `input.workspacePaths?.[0]`).
   - All `git` commands and `.gardener.json` lookups MUST target `input.cwd`, **never** `process.cwd()`.
4. **`PLUGIN_DATA` Availability:**
   - Exported automatically by Antigravity for installed plugins (`~/.gemini/config/plugins/gardener`).
   - May be `undefined` when loaded directly from `.agents/plugins/` or local test harnesses. Code MUST fall back cleanly to `path.join(os.tmpdir(), "agy-gardener-cache")` (or disable persistence gracefully) if `process.env.PLUGIN_DATA` is unset.

#### `Stop` Hook Stdin/Stdout Contract & Infinite-Loop Prevention

```mermaid
sequenceDiagram
    participant Agy as Antigravity Executor
    participant Hook as dist/gardener.mjs --hook stop
    participant Git as Git + AST Engine
    participant Data as PLUGIN_DATA State

    Agy->>Hook: stdin JSON (cwd, terminationReason, continuationActive, conversationId)
    alt terminationReason != "NO_TOOL_CALL"
        Hook-->>Agy: exit 0 -> stdout {} (allow stop immediately)
    else continuationActive == true and retries >= maxStopRetries (default 1)
        Hook-->>Agy: exit 0 -> stdout {} (prevent infinite loop)
    else Normal stop candidate
        Hook->>Git: Inspect git diff + untracked files in stdin.cwd
        Git-->>Hook: Findings[] + diffHash
        alt No blocking findings OR same diffHash seen before in this conversation
            Hook-->>Agy: exit 0 -> stdout {} (allow stop)
        else Blocking findings present
            Hook->>Data: Record (conversationId, diffHash, retryCount)
            Hook-->>Agy: exit 0 -> stdout { decision: "continue", reason: "Review Report..." }
            Agy->>Agy: Inject reason as system message -> Agent fixes flagged issues
        end
    end
```

**Exact `Stop` Hook Input Schema (camelCase, verified from `hooks.md`):**

```ts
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
  terminationReason:
    | "NO_TOOL_CALL"
    | "MAX_INVOCATIONS"
    | "MAX_FORCED_INVOCATIONS"
    | "MAX_TOKEN_BUDGET_EXCEEDED"
    | "ERROR"
    | "USER_CANCELED"
    | "TERMINAL_STEP_TYPE"
    | "TERMINAL_CUSTOM_HOOK"
    | "INJECTED_RESPONSE";
  error?: string;
  fullyIdle?: boolean;
  continuationActive?: boolean;
}
```

**Three-Layer Infinite-Loop Protection:**
1. **Termination Reason Gate:** Only analyze when `terminationReason === "NO_TOOL_CALL"`. Immediately return `{}` for `"USER_CANCELED"`, `"ERROR"`, `"MAX_INVOCATIONS"`, `"MAX_FORCED_INVOCATIONS"`, `"MAX_TOKEN_BUDGET_EXCEEDED"`, `"TERMINAL_*"`, or `"INJECTED_RESPONSE"`.
2. **Built-in `continuationActive` Guard:** By default (`maxStopRetries: 1`), if `input.continuationActive === true`, The Gardener knows the agent *already* ran a self-prune pass during this turn and immediately returns `{}`—guaranteeing **at most 1 automatic self-prune pass per user turn** with zero risk of looping.
3. **Diff-Hash Idempotency Guard (when `maxStopRetries > 1`):** If a user configures `maxStopRetries: 2`, The Gardener hashes the normalized diff (`sha256`) and stores `{ conversationId, diffHash, attempts }` in `PLUGIN_DATA/stop-state.json`. If the diff hash is unchanged from the prior attempt or `attempts >= maxStopRetries`, it immediately returns `{}`.

**Exact `Stop` Hook Output Examples (Always Exit Code `0`):**
- **Allow stop (clean diff, skipped, or fail-open error):**
  ```json
  {}
  ```
- **Block stop and request pruning:**
  ```json
  {
    "decision": "continue",
    "reason": "The Gardener detected 2 blocking issues in your current git diff:\n\n  [ERROR] src/auth.ts:14  dead-code/unused-symbol — Unused private helper `parseTokenLegacy`\n  [ERROR] src/auth.ts:42  silent-errors/empty-catch — Empty catch block swallows exceptions\n\nWarnings (informational):\n  [WARN]  src/types.ts:3  over-engineering/single-use-type — Non-exported interface `ITokenConfig` is only referenced once\n\nPlease fix the blocking [ERROR] items (or add `// gardener-ignore-next-line <rule-id>` with a brief justification if strictly intentional), then finish your response."
  }
  ```

---

### Layer 3: On-Demand Skills (`skills/*/SKILL.md`)

All three skills invoke the exact same local CLI bundle (`dist/gardener.mjs`) so rules, suppressions, and `.gardener.json` config behave identically in automatic and manual modes.

**Skill-to-Bundle Path Resolution (Zero Hardcoding):**  
Antigravity always provides the skill's absolute directory path when loading `SKILL.md`. Because every skill sits at `<plugin-root>/skills/<skill-name>/SKILL.md`, the CLI bundle is **always** at `<skill-dir>/../../dist/gardener.mjs`—working identically for global installs (`~/.gemini/config/plugins/gardener`), team installs (`.agents/plugins/gardener`), and local dev clones across Windows, macOS, and Linux.

| Skill Folder | Slash Command | `disable-model-invocation` | Mutates Files? | CLI Command Invoked |
| :--- | :--- | :--- | :--- | :--- |
| `skills/gardener-review/` | `/gardener-review` | `false` (model can trigger on *"review my diff"*) | **No (Read-only)** | `node "<skill-dir>/../../dist/gardener.mjs" review --cwd "<workspace>" [flags]` |
| `skills/gardener-prune/` | `/gardener-prune` | **`true`** (explicit user invocation only) | **Yes (Prunes diff)** | Runs `review --format json`, applies targeted edits to fix findings, then re-runs `review` to verify clean diff |
| `skills/gardener-audit/` | `/gardener-audit` | `false` (model can trigger on *"audit src/api"*) | **No (Read-only)** | `node "<skill-dir>/../../dist/gardener.mjs" audit "<target-path>" --cwd "<workspace>"` |

#### Concrete `SKILL.md` Frontmatter & Behavior Specs

**1. `skills/gardener-review/SKILL.md`**
```markdown
---
name: gardener-review
description: >-
  Run a read-only Gardener diff analysis on current git changes (unstaged,
  staged, or against a base branch) to surface dead code, silent errors,
  over-engineering, and diff bloat. Use when the user invokes /gardener-review
  or asks to review their diff for code issues and bugs before committing.
---

# Gardener Review (Read-Only)

1. Determine optional scope flags from the user's request:
   - Default (no args): unstaged + staged + untracked files.
   - "staged": pass `--staged`.
   - Branch/ref (e.g. `main`): pass `--base <ref>`.
   - Specific path (e.g. `src/auth.ts`): pass `--path <path>`.
2. Run the bundled analyzer from `<this-skill-dir>/../../dist/gardener.mjs`:
   `node "<skill-dir>/../../dist/gardener.mjs" review --cwd "<workspace-root>" [flags]`
3. Present the Review Report grouped by file with line numbers, severity, and rule IDs.
4. Do **not** modify any files. End by offering `/gardener-prune` to clean up flagged items.
```

**2. `skills/gardener-prune/SKILL.md`**
```markdown
---
name: gardener-prune
description: >-
  Analyze the current git diff with The Gardener and automatically prune
  flagged dead code, silent errors, over-engineered wrappers, and stray debug
  logs. Invoked explicitly via /gardener-prune.
disable-model-invocation: true
---

# Gardener Prune (Auto-Cleanup)

1. Run `node "<skill-dir>/../../dist/gardener.mjs" review --cwd "<workspace-root>" --format json [optional flags]`.
2. If zero findings are returned, report that the diff is already clean and stop.
3. For each finding:
   - **Auto-fix safely:** unused imports, unused newly-added private helpers, stray debug logs, trivial pass-through wrappers, and single-use private types.
   - **Fix carefully with context:** empty/swallowed `catch` blocks (propagate error or log + rethrow consistent with surrounding codebase patterns).
   - **Ask before destructive ambiguity:** if a finding looks intentional or spans public exports, ask the user or suggest `// gardener-ignore-next-line <rule-id>`.
4. Re-run `node "<skill-dir>/../../dist/gardener.mjs" review --cwd "<workspace-root>"` to confirm all pruned items are resolved.
5. Summarize every edit made in a concise bullet list.
```

**3. `skills/gardener-audit/SKILL.md`**
```markdown
---
name: gardener-audit
description: >-
  Audit an existing file or directory for dead code, silent errors,
  over-engineered abstractions, and oversized functions beyond the current git
  diff. Use when the user runs /gardener-audit <path> or asks to audit legacy
  files or modules for code hygiene.
---

# Gardener Audit (Target Path, Read-Only)

1. Identify the target file or directory from the user prompt (if omitted, ask which path to audit rather than scanning an entire monorepo blindly).
2. Run `node "<skill-dir>/../../dist/gardener.mjs" audit "<target-path>" --cwd "<workspace-root>"`.
3. Present findings prioritized by severity (`error` first, then `warn`), capped at the top 30 issues with a summary count if larger.
4. Do **not** edit files unless the user explicitly asks to fix specific findings.
```

---

### Analyzer Engine Deep Dive (`src/`)

#### 1. Git Diff Scoping (`src/git/`)

All Git commands execute via `child_process.execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 })` (argument arrays—never shell interpolation) with `-c core.quotepath=false` so UTF-8 paths are preserved on Windows and Unix.

| Mode | Git Commands Executed | What Lines Are Scanned |
| :--- | :--- | :--- |
| **Default (`Stop` hook & `review`)** | 1. `git rev-parse --show-toplevel` (confirm git repo; if fails -> exit cleanly with 0 findings)<br>2. `git diff -U0 --no-color HEAD` (covers both staged + unstaged edits against `HEAD`; if unborn `HEAD` with no commits yet, falls back to `git diff --cached -U0` + `git diff -U0`)<br>3. `git ls-files --others --exclude-standard` (newly created untracked files) | Only **added/modified line ranges** (`newStart..newEnd`) in changed files, plus all lines of untracked new files. Untouched legacy lines are never reported! |
| **Staged (`--staged`)** | `git diff --cached -U0 --no-color` | Only staged added/modified line ranges. |
| **Branch (`--base <ref>`)** | `git diff -U0 --no-color <ref>...HEAD` + working tree | All added/modified line ranges since merge-base with `<ref>`. |
| **Audit (`audit <path>`)** | No git required; recursively walks `<path>` honoring `.gitignore` + default excludes. | All lines in target files (capped at `maxAuditFiles: 200`). |

**Built-in Noise & Safety Filters (`src/git/filter.ts`):**
- Always skip deleted files, symlinks, binary files (detected via null-byte check in first 8 KB or Git binary diff marker), and files exceeding `maxFileSizeKb` (default `250 KB`).
- Default ignore globs (overridable in `.gardener.json`):
  - Lockfiles: `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lockb`, `poetry.lock`, `Cargo.lock`, `go.sum`
  - Generated / vendor dirs: `node_modules/**`, `dist/**`, `build/**`, `.next/**`, `out/**`, `coverage/**`, `vendor/**`, `__pycache__/**`, `.venv/**`
  - Minified / generated assets: `**/*.min.*`, `**/*.bundle.*`, `**/*.generated.*`, `**/*.d.ts`, `**/*.snap`
- Large diff cap: if a single diff touches more than `maxChangedFiles` (default `50`, e.g., a massive rebase or branch merge), skip automatic `Stop` hook analysis with a stderr warning so the user is never stalled.

#### 2. Parsing Architecture Comparison & Recommendation (`src/parser/`)

| Approach | Bundle & Install Footprint | Runtime Speed | Language Coverage | Bundling Reality with `esbuild` |
| :--- | :--- | :--- | :--- | :--- |
| **Option A (Selected): `web-tree-sitter` + side-by-side `dist/wasm/*.wasm`** | `dist/gardener.mjs` (~180 KB) + `dist/wasm/` (~3.0 MB total for runtime + TS, TSX, JS, Python) | **~35–80ms** cold start (lazy-loads **only** grammars needed by changed files in the diff) | **TS, TSX, JS, JSX, Python** in v1.0; adding Go/Rust/Java in v1.1 is 1 `.wasm` + 1 adapter | Clean! Never base64-inline WASM into JS; copy `.wasm` files into `dist/wasm/` during `scripts/build.mjs` and resolve via `new URL("./wasm/<file>.wasm", import.meta.url)`. |
| **Option B: `@babel/parser` (Pure JS)** | Single file ~500 KB, zero `.wasm` files | **~25–50ms** cold start | TS, TSX, JS, JSX only (no Python/Go/Rust) | Trivial single-file bundle, zero WASM loading code. |
| **Option C: TypeScript Compiler API (`typescript`)** | Single file ~3.6 MB minified | **~90–140ms** cold start | TS, TSX, JS, JSX only | Heavy JS parse overhead on every Stop hook invocation. |

**Selected v1.0 Architecture (Option A):**
- `src/parser/tree-sitter.ts` initializes `web-tree-sitter` lazily on first parseable file, resolving `dist/wasm/tree-sitter.wasm` and `dist/wasm/tree-sitter-<lang>.wasm` relative to `import.meta.url` (works from any install directory, Windows drive letter, or path containing spaces).
- Each language implements a uniform `LanguageAdapter` interface producing a normalized `ParsedFile`:

```ts
export interface ParsedFile {
  filePath: string;
  language: "typescript" | "tsx" | "javascript" | "python" | "generic";
  lines: string[];
  imports: ImportSymbol[];           // local bindings, line ranges, type-only flag
  declarations: DeclSymbol[];        // functions, classes, variables, interfaces, type aliases, isExported
  references: IdentifierRef[];       // identifier usages (excluding declaration sites & comments/strings)
  catchBlocks: CatchBlockNode[];     // try/catch or try/except body statements, hasLogOrRethrow, returnsFallback
  functions: FunctionNode[];         // name, lineCount, params, bodyStatementCount, delegatedCallTarget
  debugCalls: DebugCallNode[];       // console.log/debug, print, debugger, breakpoint
  commentLines: Set<number>;         // 1-based line numbers that are comment-only
}
```

- Because rules operate on `ParsedFile` (not raw tree-sitter node names), **all 9 v1.0 rules work across TypeScript, JavaScript, and Python automatically**, and unsupported languages seamlessly use `GenericAdapter` for `diff-bloat/*` rules.

#### 3. Exact v1.0 Rule Catalog

Every rule only emits findings on **symbols/blocks intersecting the changed line ranges** (except in `audit` mode, where the whole target file is scanned).

| Rule ID | Category | Default Severity | Detection Logic | False-Positive Mitigations |
| :--- | :--- | :--- | :--- | :--- |
| `dead-code/unused-import` | Dead Code | **`error`** | Import binding introduced or modified in diff has `0` identifier/type references in the file. | Ignores side-effect imports (`import "./polyfill"`), JSX runtime `React` in classic JSX, `import type` referenced in type positions, `_`-prefixed bindings, and Python `__init__.py` re-exports (`__all__`). |
| `dead-code/unused-symbol` | Dead Code | **`error`** | Newly-added **non-exported** top-level function, class, or variable has `0` references anywhere else in the file. | Skips `export`ed symbols, Python symbols without leading `_` in module scope when imported elsewhere or in `__all__`, `_`-prefixed placeholders, test lifecycle hooks (`describe`/`it`/`test`), and entry-point `main`. |
| `silent-errors/empty-catch` | Silent Errors | **`error`** | `catch` block (TS/JS) or `except` block (Python) intersecting changed lines contains zero executable statements (or only `pass` / `...` / comments without an intentional ignore tag). | Allows explicit `// gardener-ignore-next-line silent-errors/empty-catch` or comment containing `intentional` / `expected` (configurable via `allowCommentedCatch: false` default). |
| `silent-errors/swallowed-error` | Silent Errors | **`warn`** | `catch`/`except` block intersecting changed lines only returns a bare literal fallback (`null`, `undefined`, `false`, `[]`, `{}`, `None`, `""`) without logging, rethrowing, or calling an error reporter. | Skips if catch body contains any call matching logger/reporter patterns (`console.warn`, `console.error`, `logger.*`, `logging.*`, `captureException`, `throw`/`raise`), or if function name starts with `tryParse`/`safe`/`isValid`. |
| `over-engineering/single-use-type` | Over-Engineering | **`warn`** | Newly-added **non-exported** TS `interface` or `type` alias with `<= 1` total reference in the file (and `<= 4` fields, so complex recursive/domain schemas aren't harassed). | Skips exported types, discriminated unions (`|` with >=3 branches), generic utility types, and `.d.ts` files. |
| `over-engineering/pass-through-wrapper` | Over-Engineering | **`warn`** | Newly-added **non-exported** function/method whose entire body is a single `return otherFn(sameArgs...)` forwarding arguments verbatim with zero transformation, validation, or error handling. | Skips exported public API facades, interface/override implementations, React components, curried/bound helpers (different arity or extra bound args), and functions adding `try/catch` or logging. |
| `diff-bloat/stray-debug-log` | Diff Bloat | **`error`** | Newly-added `console.log`, `console.debug`, `debugger` (TS/JS) or `print(`, `breakpoint()`, `pdb.set_trace()` (Python). | Automatically disabled in test files (`*.test.*`, `*.spec.*`, `tests/**`), CLI entrypoints (`cli.*`, `bin/**`, `scripts/**`), and allows `console.error`/`console.warn`. |
| `diff-bloat/oversized-function` | Diff Bloat | **`warn`** | Newly-added function or method exceeds `maxFunctionLines` (default `60` non-blank lines). | Skips React JSX render components up to `90` lines (configurable), test files (`describe`/`it` blocks), and data-table/switch lookup functions. |
| `diff-bloat/excessive-comment-churn` | Diff Bloat | **`warn`** | A newly-added code hunk with `>= 12` added lines where `> 60%` of added lines are inline comments (classic AI "narrating every line" bloat). | Excludes JSDoc/TSDoc (`/** ... */`), Python module/function docstrings (`"""..."""`), license headers, and Markdown/docs files. |

#### 4. Inline Suppressions & `.gardener.json` Project Config

**Inline Suppression Syntax** (`src/rules/suppressions.ts`):
- Next line (single rule or comma-separated):
  - TS/JS: `// gardener-ignore-next-line silent-errors/empty-catch -- intentional cleanup`
  - Python: `# gardener-ignore-next-line diff-bloat/stray-debug-log -- CLI output`
- Whole file (must appear in first 10 lines):
  - `// gardener-ignore-file` or `# gardener-ignore-file`

**Project Config Schema (`.gardener.json` at workspace root):**

```json
{
  "$schema": "https://raw.githubusercontent.com/JohnLloydCanoy/gardener/main/schemas/gardener.schema.json",
  "schemaVersion": 1,
  "enabled": true,
  "blockOn": "error",
  "maxStopRetries": 1,
  "checkUpdates": true,
  "ignore": [
    "scripts/one-off/**",
    "src/legacy/**"
  ],
  "limits": {
    "maxFunctionLines": 60,
    "maxChangedFiles": 50,
    "maxFileSizeKb": 250,
    "maxCommentRatio": 0.6
  },
  "rules": {
    "dead-code/unused-import": "error",
    "dead-code/unused-symbol": "error",
    "silent-errors/empty-catch": "error",
    "silent-errors/swallowed-error": "warn",
    "over-engineering/single-use-type": "warn",
    "over-engineering/pass-through-wrapper": "warn",
    "diff-bloat/stray-debug-log": "error",
    "diff-bloat/oversized-function": "warn",
    "diff-bloat/excessive-comment-churn": "warn"
  }
}
```

*Each rule accepts `"error" | "warn" | "off"`. Invalid `.gardener.json` files log a single warning to `stderr` and fall back to safe defaults (never crashing the Stop hook).*

#### 5. Unified CLI Interface (`dist/gardener.mjs`)

| Invocation | Used By | Behavior & Exit Code |
| :--- | :--- | :--- |
| `node ./dist/gardener.mjs --hook stop` | `hooks.json` (`Stop`) | Reads Stop JSON from `stdin`; writes `{}` or `{"decision":"continue","reason":"..."}` to `stdout`. Always exits `0`. |
| `node ./dist/gardener.mjs --refresh-update-cache` | Detached bg child (spawned lazily by `review` only, never during hooks) | Fetches GitHub latest release metadata (3s timeout) and writes `$PLUGIN_DATA/update-cache.json`. Always exits `0`. |
| `node ./dist/gardener.mjs review [--cwd <dir>] [--staged] [--base <ref>] [--path <p>] [--format text\|json]` | `/gardener-review`, `/gardener-prune` | Prints formatted Review Report (or JSON), appending a plain-text update footer in text mode when cached release is newer. Exits `0` if clean/warn-only, `1` if `--ci` and errors found. |
| `node ./dist/gardener.mjs audit <path> [--cwd <dir>] [--format text\|json]` | `/gardener-audit` | Scans target file/folder ignoring git diff scoping. Prints prioritized Review Report (or JSON). |

**Standard Review Report Output Format (`src/report/formatter.ts`):**

```text
The Gardener Review (3 changed files, 48 added lines — 42ms)

  src/auth.ts
    14:1   [ERROR] dead-code/unused-symbol          Unused private helper `parseTokenLegacy`
    42:5   [ERROR] silent-errors/empty-catch        Empty catch block swallows errors silently

  src/types.ts
     3:1   [WARN]  over-engineering/single-use-type Non-exported interface `ITokenConfig` used only once

Summary: 2 errors, 1 warning (run `/gardener-prune` to clean up)
```

---

## 6. How Updates Work for Existing Users

> [!IMPORTANT]
> **Verified CLI Fact:** `agy plugin` currently provides `list`, `import`, `install`, `uninstall`, `enable`, `disable`, `validate`, and `link`—there is **no `agy plugin update`** subcommand today. The update strategy below is designed explicitly around Antigravity's real runtime behavior across all install channels.

### Update Flows by Installation Channel

| User Channel | How Updates Happen | User Action Required | Preserves `config.json` & User Prefs? |
| :--- | :--- | :--- | :--- |
| **1. GitHub Direct Install (v1.0 Launch)** | Re-installing pulls the latest commit + prebuilt `dist/` from GitHub into `~/.gemini/config/plugins/gardener`. | Run:<br>`agy plugin install https://github.com/JohnLloydCanoy/gardener`<br>*(Note: verify during Phase 1 whether `install` overwrites in-place; if `agy` rejects duplicate installs, use `agy plugin uninstall gardener && agy plugin install https://github.com/JohnLloydCanoy/gardener` and document that exact command everywhere.)* | **Yes** — Antigravity stores enable/disable state in `~/.gemini/config/config.json`, never inside the plugin folder. |
| **2. Antigravity Marketplace (Post-v1.0 Partner Listing)** | Antigravity detects bumped `version` in `plugin.json` and automatically syncs updates between the Antigravity App and Antigravity CLI, replacing the read-only `~/.gemini/config/plugins/gardener` folder. | **Zero manual steps** (automatic background sync on version bump). | **Yes** — `config.json` and `$PLUGIN_DATA` persist across upgrades. |
| **3. Team / Project-Scoped (`.agents/plugins/gardener`)** | Standard repository VCS workflow. | Maintainer runs `git submodule update --remote .agents/plugins/gardener` (or replaces vendored folder from a GitHub Release zip) and pushes; teammates get updates via `git pull`. | **Yes** — team config lives in `.gardener.json` and `config.json`. |
| **4. Local Contributor Clone** | Local rebuild & restage. | `git pull && npm install && npm run build && agy plugin install .` | **Yes** |

### Built-In Non-Intrusive Update Notifier (Lazy Check Inside `/gardener-review`)

Because GitHub-installed users do not get Marketplace auto-updates yet, v1.0 ships an optional, **zero-hook, non-blocking** update notice triggered lazily only when running `/gardener-review` (never on session start or inside the `Stop` hook):

1. **Instant Cache Read + Background Refresh (`src/update/checker.ts`):**
   - When `review` executes in plain-text mode, it reads `$PLUGIN_DATA/update-cache.json` synchronously (**< 2ms**).
   - Only if the cache is missing or `Date.now() - lastCheckedAt > 24h`, it spawns a detached, unref'd background process (`spawn(process.execPath, [bundlePath, "--refresh-update-cache"], { detached: true, stdio: "ignore", windowsHide: true }).unref()`) that queries `https://api.github.com/repos/JohnLloydCanoy/gardener/releases/latest` with a hard **3-second timeout** and writes the result to `$PLUGIN_DATA/update-cache.json`.
   - `review` itself **never waits for the network** and stays instant even offline.
2. **Plain-Text Review Report Footer:**
   - When cached `latestVersion > currentVersion` (strict SemVer), `review` appends a single plain-text footer line at the bottom of the Review Report (omitted in `--format json` mode so machine-readable output stays strictly valid JSON):
     ```text
     Note: The Gardener v1.1.0 is available (installed: v1.0.0) — update with: agy plugin install https://github.com/JohnLloydCanoy/gardener
     ```
3. **Offline & Opt-Out Guarantees:**
   - Offline environments, corporate proxies, or GitHub API rate limits fail silently without printing user-facing errors.
   - Instant opt-out via `"checkUpdates": false` in `.gardener.json` OR environment variable `GARDENER_NO_UPDATE_CHECK=1`.
   - Automatic suppression for Marketplace-managed installs or when running in CI (`process.env.CI === "true"`).

### Zero-Breakage Upgrade & Migration Guarantees

1. **Read-Only `$PLUGIN_ROOT` vs Writable `$PLUGIN_DATA`:**
   - Never write cache/state inside `$PLUGIN_ROOT` (Antigravity replaces `$PLUGIN_ROOT` on update and treats it as read-only).
   - Store only disposable, rebuildable state in `$PLUGIN_DATA` (`update-cache.json`, `stop-state.json`), tagged with `cacheVersion: 1`. If a future version changes cache structure or `$PLUGIN_DATA` is wiped on uninstall, The Gardener recreates it silently.
2. **Backward-Compatible `.gardener.json` (`schemaVersion`):**
   - Always include optional `"schemaVersion": 1` (defaults to `1` when omitted).
   - If a rule is ever renamed in v1.x/v2.x, keep a `LEGACY_RULE_ALIASES` map so old `.gardener.json` overrides and `// gardener-ignore-next-line` comments continue working with a non-fatal stderr deprecation hint.
   - Unknown keys in `.gardener.json` (e.g., from a newer teammate's config when another teammate is on an older version) are stripped safely via Zod `.passthrough()` / gentle warning rather than throwing validation errors.
3. **SemVer Stability Contract:**
   - `PATCH` (`1.0.x`): Bug fixes, false-positive reductions, grammar updates. Never tightens blocking behavior.
   - `MINOR` (`1.x.0`): New languages and new rules. New rules **always launch at `"warn"` severity** by default so existing users' workflows are never suddenly blocked after an update.
   - `MAJOR` (`2.0.0`): Breaking `.gardener.json` schema changes or promoting rules to default `"error"`.
4. **Version Lockstep & Release Hygiene:**
   - `scripts/check-version-sync.mjs` runs in CI to guarantee `package.json.version === plugin.json.version`.
   - Every release updates `CHANGELOG.md` and tags `vX.Y.Z` to trigger GitHub Releases (which also feeds the lazy `/gardener-review` update check).

---

## 7. Production Polish, Quality Gates & Roadmap

### Performance Budget & Fail-Open Safety

Hooks execute synchronously in Antigravity's agent loop. Slow or brittle hooks destroy developer trust.

- **Target Latency:**
  - Session startup overhead: **0ms** (no startup hook registered).
  - `Stop` hook (typical 1–10 file diff): **< 150ms** total (Node startup ~35ms + `git diff` ~20ms + lazy WASM load ~35ms + AST rules ~20ms).
  - **Hard Internal Deadline:** `4,000ms` internal budget inside the `10s` `hooks.json` timeout. If remaining budget runs low while iterating files, stop scanning further files and report already-collected findings (or allow stop cleanly).

| Failure / Edge Scenario | Fail-Open Behavior | Exit Code & Stdout |
| :--- | :--- | :--- |
| Workspace is not a Git repository | Skip diff analysis silently. | `0` -> `{}` |
| `git` binary missing from `PATH` | Log one-line hint to `stderr`, skip check. | `0` -> `{}` |
| Syntax error in partially-edited user file | Tree-sitter produces partial AST safely; skip unreliable symbol checks for that file rather than emitting false positives. | `0` -> valid JSON |
| Corrupt `.gardener.json` | Log warning to `stderr`, fall back to built-in defaults. | `0` -> valid JSON |
| Unhandled exception or WASM load failure | Top-level `try/catch` logs diagnostic to `stderr` and fails open—**never traps the agent or user**. | `0` -> `{}` |
| Massive diff (`> maxChangedFiles`) | Log skip note to `stderr`, allow stop. | `0` -> `{}` |
| Unborn Git repo (`git init` with 0 commits) | Fallback to `git diff --cached` + untracked files seamlessly. | `0` -> valid JSON |

### Privacy & Security

- **100% Local Static Analysis:** Source code, file names, and diffs **never** leave the user's machine. Zero telemetry, zero analytics, zero LLM API calls from the analyzer.
- **100% Offline Hooks & Lazy Optional Update Check:** All lifecycle hooks (`Stop`) run 100% offline with zero outbound network calls. The only optional network request in the entire codebase is the 24-hour cached `GET https://api.github.com/repos/JohnLloydCanoy/gardener/releases/latest` check triggered lazily when running `/gardener-review` (sends only `User-Agent: agy-gardener/<version>`, zero workspace/user identifiers, and fully opt-outable via `"checkUpdates": false` or `GARDENER_NO_UPDATE_CHECK=1`).
- **Command Injection Immunity:** All `git` invocations use `execFileSync("git", [...args])` with explicit `--` path separators—never shell string concatenation.

### CI/CD Workflows (`.github/workflows/`)

**1. `ci.yml` (runs on every push & PR across `ubuntu-latest` and `windows-latest`):**
1. `npm ci`
2. `npm run typecheck` (`tsc --noEmit`)
3. `npm test` (`vitest run` — unit + hook integration tests)
4. `npm run build` (`node scripts/build.mjs`)
5. **Committed `dist/` Freshness Check:** `git diff --exit-code dist/` (fails PR if contributor changed `src/` without rebuilding `dist/gardener.mjs`!)
6. **Manifest & Version Sync Check:** `node scripts/check-version-sync.mjs` + validate `plugin.json` against the official Antigravity plugin JSON schema and validate `hooks.json` structure & `skills/*/SKILL.md` frontmatter matching.

**2. `release.yml` (runs on pushing SemVer tag `v*.*.*`):**
1. Verify tag version matches `plugin.json` and `package.json`.
2. Run full CI test & build matrix.
3. Package a clean `gardener-vX.Y.Z.zip` release artifact (containing `plugin.json`, `hooks.json`, `README.md`, `how-to-use.md`, `LICENSE`, `assets/`, `rules/`, `skills/`, `dist/`, `schemas/`) and publish a GitHub Release with notes extracted from `CHANGELOG.md`.

---

### Phased Implementation Roadmap

#### Phase 1 — Plugin Scaffold, Rules, Skills & Validation (MVP Shell)
- Delete `hook.json` and `skills/the-gardener/`; add `plugin.json`, `hooks.json`, `assets/logo.svg`, `LICENSE`, `CONTRIBUTING.md`, `.gitignore`, `package.json`, `tsconfig.json`.
- Author `rules/AGENTS.md` (<2.2 KB) and the three skills (`skills/gardener-review/SKILL.md`, `skills/gardener-prune/SKILL.md`, `skills/gardener-audit/SKILL.md`).
- Build a stub `src/cli.ts` + `scripts/build.mjs` producing a working `dist/gardener.mjs` that passes `Stop` stdin/stdout round-trips.
- **Exit Criteria:** `agy plugin validate --strict .` exits `0` with 0 errors and 0 warnings; `agy plugin install .` succeeds; verify in-place re-install vs `uninstall && install` behavior on `agy`.

#### Phase 2 — Git Diff Engine, Lazy WASM Parser, Core Rules & Stop Hook
- Implement `src/git/` (staged + unstaged + untracked + filters + Windows path normalization).
- Implement `src/parser/` (`web-tree-sitter` lazy loader + `TypeScriptAdapter`, `PythonAdapter`, `GenericAdapter`).
- Implement all 9 v1.0 rules across `dead-code.ts`, `silent-errors.ts`, `over-engineering.ts`, and `diff-bloat.ts`.
- Implement `src/hooks/stop.ts` with `terminationReason`, `continuationActive`, diff-hash loop guard, and `src/report/formatter.ts`.
- **Exit Criteria:** All unit + fixture tests pass; `Stop` hook blocks seeded bugs/issues in a temp git repo and completes in `<150ms`.

#### Phase 3 — Config, Suppressions, Audit Mode & Lazy Update Notifier
- Implement `.gardener.json` Zod loader (`src/config/`), `schemas/gardener.schema.json`, and inline/file suppressions (`src/rules/suppressions.ts`).
- Implement `audit <path>` command for `/gardener-audit`.
- Implement `src/update/` (`checker.ts`, `semver.ts`) so `review` (`/gardener-review`) lazily refreshes `$PLUGIN_DATA/update-cache.json` and renders a plain-text update footer in text output (zero hook involvement).
- **Exit Criteria:** Full integration suite green on Windows & Linux; offline, opt-out, and fail-open tests pass.

#### Phase 4 — Docs, CI/CD & `v1.0.0` Release
- Finalize `README.md`, `how-to-use.md`, and `CHANGELOG.md` (with verified install/update commands).
- Add `.github/workflows/ci.yml` and `release.yml`.
- End-to-end live verification inside an `agy` session, tag `v1.0.0`, and verify fresh install via `agy plugin install https://github.com/JohnLloydCanoy/gardener`.

#### Post-v1.0 Backlog (`v1.1+` & `v2.0`)
- **v1.1:** Submit to **Antigravity Marketplace** (`antigravity-plugins-partners`); add Go, Rust, and Java tree-sitter adapters; add `/gardener-init` helper to scaffold `.gardener.json`.
- **v1.2:** Cross-file unused export detection within the diff (`--cross-file`); optional `PreInvocation` diff-drift warning when a task grows unexpectedly large.
- **v2.0:** Project-local custom rule definitions in `.gardener.json`; interactive MCP App diff-hygiene dashboard view.

---

## 8. Verification Plan

### Automated Verification Suite (`npm test` + CLI Validation)

1. **Manifest & Plugin Validation:**
   ```bash
   agy plugin validate --strict .
   node scripts/check-version-sync.mjs
   ```
2. **Unit Tests (`tests/unit/` via Vitest):**
   - `diff-parser.test.ts`: hunk line-range math, renamed files, untracked files, Windows CRLF & backslash paths, unborn `HEAD`.
   - `rules/*.test.ts`: positive + negative (anti-false-positive) test fixtures for every rule across TS, TSX, JS, and Python (e.g., verify exported helpers, commented intentional catches, `console.error`, test files, and `import type` are **not** falsely flagged).
   - `suppressions.test.ts`: `gardener-ignore-next-line` (single rule, multi-rule, with reason) and `gardener-ignore-file`.
   - `config-loader.test.ts`: defaults, rule overrides, invalid JSON fallback, unknown-key forward compatibility.
   - `update-checker.test.ts`: SemVer comparisons (`1.0.0` < `1.0.1` < `1.1.0` < `2.0.0`), 24h cache TTL, opt-out env/config.
3. **Hook & CLI Integration Tests (`tests/integration/`):**
   - `stop-hook.test.ts`:
     - Spawn `node ./dist/gardener.mjs --hook stop` against a temporary git repo with seeded bugs/issues -> assert exit code `0`, valid JSON stdout with `decision === "continue"`, and `<300ms` wall time.
     - Re-run with `"continuationActive": true` -> assert stdout is `{}` (no infinite loop).
     - Re-run with `"terminationReason": "USER_CANCELED"` -> assert stdout is `{}`.
     - Run against a non-git temp folder -> assert exit code `0` and stdout `{}` (fail-open).
   - `cli-commands.test.ts`:
     - Run `review` and `audit` against TS/JS/Python fixtures -> verify expected findings in both text and JSON formats.
     - Run `review` with pre-populated `PLUGIN_DATA/update-cache.json` containing a newer version (`latestVersion: "9.9.9"`) -> assert the plain-text Review Report appends the update notice footer, and verify the footer is omitted when `"checkUpdates": false` in `.gardener.json` or `GARDENER_NO_UPDATE_CHECK=1` is set (and omitted in `--format json` output).

### Manual End-to-End Verification Checklist (Live `agy` Session)

- [ ] Install locally via `agy plugin install .` and verify `agy plugin list --json` shows `gardener` enabled with `rules/AGENTS.md`, `hooks.json`, and 3 skills (`gardener-review`, `gardener-prune`, `gardener-audit`).
- [ ] Start a new `agy` session in a sample TypeScript/Python git repo and ask the agent to write a helper containing an intentional empty `catch (e) {}` and unused helper -> confirm the `Stop` hook intercepts once, injects the Review Report, and the agent fixes the issues cleanly without looping.
- [ ] Run `/gardener-review` on a dirty working tree -> confirm read-only Review Report with zero file modifications.
- [ ] Run `/gardener-prune` -> confirm targeted cleanup + verification pass.
- [ ] Run `/gardener-audit src/` -> confirm legacy findings outside current git diff are reported read-only.
- [ ] Test `agy plugin disable gardener` -> confirm rules/hooks stop firing; run `agy plugin enable gardener` -> confirm reactivation.
- [ ] Push to GitHub and test fresh install on a clean profile via `agy plugin install https://github.com/JohnLloydCanoy/gardener`.
