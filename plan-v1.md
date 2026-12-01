# The Gardener — Technical Blueprint (`plan-v1.md`)

> **Status:** Approved v1.0 — Ready for Implementation  
> **Target Platform:** Antigravity (`agy` CLI, Antigravity App, Antigravity IDE, IDE Extensions)  
> **Repository:** `https://github.com/JohnLloydCanoy/the-gardener`  
> **Runtime Requirement:** Node.js `>= 20` (verified on Node `v24.18.0`, Windows / macOS / Linux) + `git`

---

## 1. Name, Identity & Description

### Plugin Identity

| Field | Value | Notes |
| :--- | :--- | :--- |
| **Canonical Slug (`name`)** | `the-gardener` | Lowercase `kebab-case`, matches `^[a-z0-9]+(-[a-z0-9]+)*$`. Used as CLI identifier (`agy plugin enable the-gardener`), install folder (`~/.gemini/config/plugins/the-gardener`), and `config.json` key. |
| **Display Name (`displayName`)** | `The Gardener` | Clean brand title shown in Marketplace cards and plugin lists (no `"Plugin"` suffix, no `"Antigravity"`/`"Gemini"` prefix per Marketplace naming rules). |
| **Tagline** | *Anchor codebase quality. Catch AI code issues and bugs before they ship.* | Short positioning statement for README & Marketplace. |
| **Description (`description`)** | `Just like a gardener tending your backyard, The Gardener checks your git diff before AI finishes—catching silent errors, safety bypasses, and debug bloat.` | 154 characters (within the 120–160 character Marketplace sweet spot); used in `plugin.json` and `README.md` (separate from the `rules/AGENTS.md` persona prompt). |
| **Version (`version`)** | `1.0.0` | SemVer `MAJOR.MINOR.PATCH`; kept in strict lockstep with `package.json`. |
| **Repository (`repository`)** | `https://github.com/JohnLloydCanoy/the-gardener` | String URL (required string type per official plugin JSON schema). |
| **License (`license`)** | `MIT` | Standard permissive SPDX identifier. |
| **Target Surfaces** | Antigravity CLI (`agy`), Antigravity App, Antigravity IDE, IDE Extensions | All surfaces share `~/.gemini/config/plugins/` and `hooks.json` / `rules/`. |

### Official `plugin.json` Manifest

Validated against `https://antigravity.google/schemas/v1/plugin.json` (`additionalProperties: false`) and `agy plugin validate --strict`:

```json
{
  "$schema": "https://antigravity.google/schemas/v1/plugin.json",
  "name": "the-gardener",
  "displayName": "The Gardener",
  "version": "1.0.0",
  "description": "Just like a gardener tending your backyard, The Gardener checks your git diff before AI finishes—catching silent errors, safety bypasses, and debug bloat.",
  "logo": "assets/logo.svg",
  "author": {
    "name": "John Lloyd Canoy",
    "url": "https://github.com/JohnLloydCanoy"
  },
  "homepage": "https://github.com/JohnLloydCanoy/the-gardener#readme",
  "repository": "https://github.com/JohnLloydCanoy/the-gardener",
  "license": "MIT",
  "keywords": [
    "code-quality",
    "static-analysis",
    "diff-review",
    "clean-code",
    "error-handling",
    "guardrails"
  ]
}
```

### What The Gardener Solves (5 Common AI Code Issues)

AI coding agents optimize for *getting a task working*, often across multi-turn retries. The Gardener separates issues it **deterministically enforces** in the automatic `Stop` hook from subjective/cross-file issues it **proactively guides** via `rules/AGENTS.md`:

#### Hard-Enforced by the `Stop` Hook (Automatic Scanner)

| Issue Category | Enforcement | Concrete Examples | How The Gardener Handles It |
| :--- | :--- | :--- | :--- |
| **1. Silent Errors** | **Scanner (`error` / `warn`)** | Empty `catch (e) {}` / `except: pass` blocks, or catches silently returning bare defaults (`null`/`[]`/`false`) without logging or rethrowing. | Deterministically blocks empty `catch`/`except` blocks (`error`) and warns on silent fallback returns (`warn`). |
| **2. Debug & Comment Bloat** | **Scanner (`error` / `warn`)** | Stray `debugger`/`breakpoint()` statements, leftover `console.log`/`print()` calls, and hunks with >60% chatty inline comment churn. | Deterministically blocks stray debugger breakpoints (`error`) and warns on debug logs and excessive comment churn (`warn`). |
| **3. AI Shortcuts & Safety Bypasses** | **Scanner (`error` / `warn`)** | Comment-based bypasses (`@ts-ignore`, `eslint-disable`, bare `# type: ignore`/`# noqa`), skipped tests (`it.skip`, `@pytest.mark.skip`), placeholder stubs (`TODO`/`NotImplementedError`), and `as any` casts in production code. | Deterministically blocks comment-based safety bypasses, skipped tests, and unimplemented stubs (`error`), while warning on `as any` casts in production code (`warn`). |

#### Soft-Guided by Always-On Rules (`rules/AGENTS.md`)

| Issue Category | Enforcement | Concrete Examples | How The Gardener Handles It |
| :--- | :--- | :--- | :--- |
| **4. Dead Code** | **Rules only (`AGENTS.md`)** | Orphaned helper functions, unused variables, and leftover imports abandoned after retry loops. | Steered proactively via always-on instructions so the agent trims leftover code before finishing (not checked by the local v1.0 scanner). |
| **5. Over-Engineered & Oversized Code** | **Rules only (`AGENTS.md`)** | Single-use non-exported interfaces/types, trivial pass-through wrapper functions, and overly long (>60-line) newly-added functions. | Steered proactively via minimalism guardrails favoring direct, focused, idiomatic code (not checked by the local v1.0 scanner). |

### Explicit Non-Goals (What The Gardener Does *Not* Replace)

The Gardener is an **AI-diff hygiene layer**, not a replacement for your existing toolchain:
- **Not a formatter:** Does not replace Prettier, Biome, `gofmt`, or `ruff format`.
- **Not a full type-checker or compiler:** Does not replace `tsc`, `mypy`, `pyright`, or `cargo check`.
- **Not a style/security linter:** Does not duplicate hundreds of ESLint/Ruff/Semgrep rules. It focuses exclusively on *high-signal AI-generated bugs and code issues* scoped to the current diff so it stays fast (`<50ms`) and quiet.
- **Not a legacy code policer on every turn:** Automatic `Stop` hook checks **never** flag untouched pre-existing lines.

---

## 2. Approved v1.0 Design Decisions

> [!IMPORTANT]
> The following 5 architectural choices are locked in as the baseline for v1.0 implementation.

1. **Distribution Layout — Repo Root as Plugin Root + Committed `dist/`**
   - `agy plugin install https://github.com/JohnLloydCanoy/the-gardener` clones the repository directly into `~/.gemini/config/plugins/the-gardener` without running `npm install` or `npm run build`.
   - **Decision:** Keep the repository root as `<plugin-root>` and commit the single compiled ~50 KB `dist/gardener.mjs` bundle on `main`, enforced by a CI freshness check (`git diff --exit-code dist/`).

2. **v1.0 Zero-WASM Comment/String-Aware Scanner + Always-On Rules**
   - **Decision:** Use a **zero-dependency extension-aware comment/string lexer & block scanner** (`src/scanner/lexer.ts` + `src/scanner/blocks.ts`) bundled into a single ~50 KB `dist/gardener.mjs` that runs in `<50ms` across **all languages** with zero native or WASM binaries. Deterministic high-signal bugs (9 rules) are checked automatically by the `Stop` hook scanner, while semantic concerns (dead code, single-use wrappers, oversized functions) are steered proactively via `rules/AGENTS.md`.

3. **Default `Stop` Hook Blocking Severity**
   - **Decision:** **Block (`decision: "continue"`) only on the 5 deterministic `error`-severity scanner rules** (`silent-errors/empty-catch`, `diff-bloat/stray-debugger`, `anti-cheating/safety-suppression`, `anti-cheating/skipped-test`, `anti-cheating/unimplemented-stub`). The 4 deterministic `warn` scanner rules (`silent-errors/swallowed-error`, `diff-bloat/stray-debug-log`, `diff-bloat/excessive-comment-churn`, `anti-cheating/unsafe-type-cast`) are informational by default and can be upgraded to blocking via `"blockOn": "warn"` in `.gardener.json`. Semantic concerns (`dead-code/*`, `over-engineering/*`, `diff-bloat/oversized-function`) are handled proactively by Layer 1 (`rules/AGENTS.md`) rather than the local `Stop` hook scanner.

4. **Cleanup of Existing Placeholder Files (Zero-Skill v1.0)**
   - **Decision:**
     - **Delete** empty `hook.json` (typo) -> create `hooks.json` (Antigravity strictly requires plural `hooks.json` at plugin root).
     - **Delete** the entire `skills/` directory (including the empty `skills/the-gardener/` placeholder) because v1.0 ships **zero skills and zero slash commands** to avoid `/` menu clutter.

5. **Author Attribution & License**
   - **Decision:** `author: { "name": "John Lloyd Canoy", "url": "https://github.com/JohnLloydCanoy" }` and `MIT` license.

---

## 3. Detailed File Structure

### Annotated Repository Tree

Legend: `[NEW]` create file | `[MODIFY]` update existing file | `[DELETE]` remove placeholder/typo

```text
the-gardener/                                  # Repository root == <plugin-root>
├── plan-v1.md                         [KEEP]   # This technical blueprint
├── plugin.json                        [MODIFY] # Antigravity plugin manifest (replaces empty file)
├── hooks.json                         [NEW]    # Lifecycle hook: Stop only
├── hook.json                          [DELETE] # Typo placeholder (ignored by Antigravity)
├── README.md                          [MODIFY] # Marketplace Overview & GitHub landing page
├── how-to-use.md                      [MODIFY] # Daily workflows, config, update & troubleshooting guide
├── CHANGELOG.md                       [NEW]    # SemVer release history (Keep a Changelog format)
├── CONTRIBUTING.md                    [NEW]    # Contributor guide (NEVER name this root AGENTS.md!)
├── LICENSE                            [NEW]    # MIT License text
├── package.json                       [NEW]    # Build/test scripts, devDeps (esbuild, vitest, zod)
├── package-lock.json                  [NEW]    # Deterministic lockfile
├── tsconfig.json                      [NEW]    # Strict TypeScript compiler config (ESM, NodeNext)
├── vitest.config.ts                   [NEW]    # Vitest test runner config
├── .gitignore                         [NEW]    # Ignores node_modules/, coverage/, *.log (tracks dist/)
│
├── assets/
│   └── logo.svg                       [NEW]    # 1:1 square SVG (>=128x128 viewBox, ~10% padding, light+dark safe)
│
├── rules/
│   └── AGENTS.md                      [MODIFY] # Always-on coding & minimalism rules (~2 KB, replaces empty file)
│
├── skills/                            [DELETE] # Remove entire placeholder directory (v1.0 ships zero skills / zero slash commands)
│
├── src/                               [NEW]    # TypeScript zero-WASM scanner & hook engine source
│   ├── cli.ts                         [NEW]    # Entry point: --hook stop + standalone check command (terminal/CI)
│   ├── types.ts                       [NEW]    # Shared Finding, Severity, DiffFile, HookPayload types
│   ├── config/
│   │   ├── schema.ts                  [NEW]    # Zod schema for .gardener.json
│   │   └── loader.ts                  [NEW]    # Discovers & merges .gardener.json from workspace root
│   ├── git/
│   │   ├── diff.ts                    [NEW]    # Safe execFileSync git diff (staged + unstaged + untracked + full diffHash)
│   │   ├── parser.ts                  [NEW]    # Unified diff parser -> added/modified line ranges per file
│   │   └── filter.ts                  [NEW]    # Ignores binaries, lockfiles, generated dirs, oversized files
│   ├── scanner/
│   │   ├── lexer.ts                   [NEW]    # Zero-dep extension-aware comment/string tokenizer exposing codeLines, commentTokens & stringTokens
│   │   └── blocks.ts                  [NEW]    # Brace & Python-indent catch/except/function block extractor
│   ├── rules/
│   │   ├── index.ts                   [NEW]    # Rule registry, severity resolution & execution orchestrator
│   │   ├── suppressions.ts            [NEW]    # Parses gardener-ignore-next-line & gardener-ignore-file
│   │   ├── silent-errors.ts           [NEW]    # silent-errors/empty-catch, silent-errors/swallowed-error
│   │   ├── diff-bloat.ts              [NEW]    # diff-bloat/stray-debugger, stray-debug-log, comment-churn
│   │   └── anti-cheating.ts           [NEW]    # anti-cheating/safety-suppression, unsafe-type-cast, skipped-test, unimplemented-stub
│   ├── hooks/
│   │   ├── io.ts                      [NEW]    # Stdin JSON reader, stdout JSON writer, fail-open wrapper
│   │   └── stop.ts                    [NEW]    # Stop hook handler + dirty-tree guard + turn-scoped retry/diff-hash guard
│   └── report/
│       └── formatter.ts               [NEW]    # Human-readable Check Report + machine-readable JSON output
│
├── scripts/
│   ├── build.mjs                      [NEW]    # esbuild bundler -> single ~50 KB dist/gardener.mjs
│   └── check-version-sync.mjs         [NEW]    # Verifies package.json version === plugin.json version
│
├── dist/                              [NEW]    # Committed zero-build runtime artifact (NO node_modules needed)
│   └── gardener.mjs                   [NEW]    # Single-file ~50 KB ESM bundle (Node >=20 built-ins only)
│
├── tests/                             [NEW]    # Automated test suite (Vitest)
│   ├── unit/
│   │   ├── diff-parser.test.ts        [NEW]    # Unified diff line-mapping & untracked diffHash tests
│   │   ├── scanner.test.ts            [NEW]    # Extension-aware comment/string lexer, token spans & block extraction tests
│   │   ├── config-loader.test.ts      [NEW]    # .gardener.json defaults & overrides tests
│   │   ├── suppressions.test.ts       [NEW]    # Inline & file-level ignore directive tests
│   │   └── rules/
│   │       ├── silent-errors.test.ts  [NEW]
│   │       ├── diff-bloat.test.ts     [NEW]
│   │       └── anti-cheating.test.ts  [NEW]
│   ├── integration/
│   │   ├── stop-hook.test.ts          [NEW]    # Spawns dist/gardener.mjs with Stop stdin JSON in temp git repo
│   │   └── cli-commands.test.ts       [NEW]    # Tests standalone check command across multi-language fixtures
│   └── fixtures/                      [NEW]    # Small clean vs buggy multi-language sample files
│
└── .github/
    └── workflows/
        └── ci.yml                     [NEW]    # Typecheck, unit/integration tests, dist freshness, schema check
```

### `agy plugin validate --strict` Pitfalls to Avoid

Antigravity's plugin validator inspects the plugin root using the exact runtime loader. Avoid these real pitfalls:

| Pitfall | Why It Fails or Warns | How This Blueprint Prevents It |
| :--- | :--- | :--- |
| **`hook.json` or `hooks/hooks.json`** | Native plugins strictly load `<plugin-root>/hooks.json`. `hooks/hooks.json` emits a warning and is ignored; `hook.json` is silently ignored. | Delete `hook.json`; place hooks at `<plugin-root>/hooks.json`. |
| **Root `AGENTS.md` or `GEMINI.md`** | Antigravity loads plugin rules **only** from `rules/`. A root `AGENTS.md` triggers a validation warning. | Put plugin rules in `rules/AGENTS.md` and contributor docs in `CONTRIBUTING.md`. |
| **`repository` as object in `plugin.json`** | The official `$schema` defines `"repository": { "type": "string" }` with `additionalProperties: false`. Passing `{ "type": "git", "url": "..." }` fails schema validation. | Use plain HTTPS string `"https://github.com/JohnLloydCanoy/the-gardener"`. |
| **Missing/external `logo` path** | Marketplace requires a bundled local 1:1 square icon (`>=128x128px`, light/dark legible). External URLs or missing paths warn. | Bundle `assets/logo.svg` locally and reference `"logo": "assets/logo.svg"`. |
| **Directory name vs `config.json` key** | Antigravity keys enable/disable state in `~/.gemini/config/config.json` by the plugin's **directory name** (e.g., `the-gardener`), not `displayName`. | Ensure your local dev clone folder is named `the-gardener` when using `agy plugin link .`, so `config.json` keys match. Installing via `agy plugin install` stages under `the-gardener`, and team manual installs must copy into `.agents/plugins/the-gardener/`. |

---

## 4. How to Download & Install (All Paths)

### Prerequisites

- **Antigravity** (`agy` CLI, Antigravity App, or Antigravity IDE)
- **Node.js `>= 20.0.0`** available on `PATH` (`node --version`)
- **Git `>= 2.20`** available on `PATH` (`git --version`) — if a workspace is not a Git repository, The Gardener fails open and skips diff checks cleanly.

### Path A: Direct from GitHub (Primary v1.0 Channel)

Install globally into `~/.gemini/config/plugins/the-gardener` from any terminal:

```bash
agy plugin install https://github.com/JohnLloydCanoy/the-gardener
```

**Why this works with zero build step:**  
When `agy plugin install <github-url>` runs, Antigravity clones and stages the repository into `~/.gemini/config/plugins/the-gardener` without running `npm install` or build scripts. Because The Gardener commits its single self-contained ~50 KB `dist/gardener.mjs` bundle directly in the repository (with zero `node_modules` imports or native/WASM binaries), the plugin works immediately after install on Windows, macOS, and Linux.

### Path B: Antigravity Marketplace (Post-v1.0 Partner Submission)

Once v1.0 is stable and validated via `agy plugin validate --strict .`, submit the plugin through the Antigravity Marketplace Partner Intake Form for listing in `antigravity-plugins-partners`. Once approved, users can install via:

- **CLI (shell):**
  ```bash
  agy plugin install the-gardener@antigravity-plugins-partners
  ```
- **CLI (interactive session):**
  ```text
  /plugin install the-gardener@antigravity-plugins-partners
  ```
- **Antigravity App:** Open **Customizations > Marketplace**, search **The Gardener**, and click **Add** (automatically syncs to the CLI's **Installed** tab).
- **One-click Deep Link (for README / docs):**
  ```text
  antigravity://customizations/marketplaces/antigravity-plugins-partners/plugins/the-gardener
  ```

### Path C: Team / Project-Scoped Install (Shared via Git)

Teams can enforce The Gardener automatically for every developer who clones their project without requiring global setup:

**Option C1 — Vendored inside `.agents/plugins/`:**
1. Copy or submodule the repository into `.agents/plugins/the-gardener/` (folder name **must** be `the-gardener` so `config.json` overrides align consistently):
   ```bash
   git submodule add https://github.com/JohnLloydCanoy/the-gardener.git .agents/plugins/the-gardener
   ```
2. Commit `.gitmodules` and `.agents/plugins/the-gardener`. Antigravity automatically discovers `.agents/plugins/the-gardener/` for any session inside the repo.

**Option C2 — Registered via `.agents/plugins.json`:**  
If your team keeps shared tooling under a custom directory (e.g., `tools/antigravity-plugins/the-gardener/`), commit `.agents/plugins.json`:

```json
{
  "entries": [
    {
      "path": "tools/antigravity-plugins",
      "include_only": ["the-gardener"]
    }
  ]
}
```

### Path D: Local Development / Contributor Install

```bash
git clone https://github.com/JohnLloydCanoy/the-gardener.git
cd the-gardener
npm install
npm run build
agy plugin validate --strict .
agy plugin link .
```

**Note:** Use `agy plugin link .` for local development—`install .` copies `node_modules/` and `.git/` (and can fail on Git `fsmonitor` sockets), whereas `link .` symlinks the working repo cleanly for development.

### Verification & Lifecycle Management

```bash
# Verify plugin manifest, rules, and hooks
agy plugin validate --strict .

# Confirm installation and inspect discovered components
agy plugin list
agy plugin list --json

# Temporarily pause or resume The Gardener (updates ~/.gemini/config/config.json)
agy plugin disable the-gardener
agy plugin enable the-gardener

# Uninstall cleanly
agy plugin uninstall the-gardener
```

*(Users can also toggle or uninstall inside an interactive CLI session via `/plugin`, or in the Antigravity App under **Customizations > Installed**.)*

---

## 5. How It Works (End-to-End Architecture & Lifecycle)

### 2-Layer Defense Overview

```mermaid
flowchart TD
    UserTask["User sends coding task in agy CLI / App / IDE"] --> Layer1["Layer 1: Prevention (rules/AGENTS.md always-on rules)"]
    Layer1 --> AgentWork["Agent writes and edits code in workspace"]
    AgentWork --> FinishAttempt["Agent finishes turn (NO_TOOL_CALL)"]
    FinishAttempt --> Layer2["Layer 2: Automatic Gate (Stop Hook -> node ./dist/gardener.mjs --hook stop)"]
    Layer2 --> LoopGuard{"Loop / Idle Guard: non-NO_TOOL_CALL, fullyIdle=false, or stop-state retry cap?"}
    LoopGuard -- "Yes (allow stop)" --> AllowStop["Output {} -> Agent completes turn"]
    LoopGuard -- "No" --> ActivityGuard{"Turn Activity / Dirty-Tree Guard: file-editing tool ran this turn and diffHash changed?"}
    ActivityGuard -- "No (read-only turn on dirty tree)" --> AllowStop
    ActivityGuard -- "Yes (run diff scan)" --> DiffEngine["Git Diff + Zero-WASM Comment/String-Aware Scanner (under 50ms)"]
    DiffEngine --> ErrorCheck{"Any error-severity issues in changed lines?"}
    ErrorCheck -- "No (clean or warn-only)" --> AllowStop
    ErrorCheck -- "Yes (issues found)" --> RecordState["Record conversationId, turnKey, executionNum, diffHash, attempts in stop-state.json"]
    RecordState --> BlockStop["Output decision: continue + Check Report"]
    BlockStop --> SelfPrune["Agent fixes its own code issues and finishes turn"]
    SelfPrune --> Layer2
```

---

### Layer 1: Prevention (`rules/AGENTS.md`)

`rules/AGENTS.md` is automatically injected as an always-on rule whenever the plugin is enabled.

- **Context Budget Discipline:** Antigravity enforces a **24 KB per-file cap** and a **20,000-token aggregate budget** across all always-on rules (`defaultRulesBudget`). Over-budget rules get demoted to file-path pointers.
- **Target Size:** Keep `rules/AGENTS.md` strictly under **2.2 KB (~500 tokens)**—dense, imperative, zero fluff, zero duplication of basic coding knowledge.

**Concrete `rules/AGENTS.md` Blueprint:**

```markdown
# The Gardener — Minimalism & Hygiene Guardrails

You are a careful gardener tending a live codebase. Keep code clean through steady trimming, not endless growth. Before finishing, inspect your diff and clip unused imports, stray debug logs, empty catches, or shortcuts.

Apply these constraints to every code edit:

## 1. Keep Diffs Tight & Scoped
- Change only lines required by the user's request; do not reformat or reorganize untouched code.
- Keep new functions focused (prefer <= 60 lines). Extract only when a cohesive boundary improves readability.
- Remove stray debug statements (`console.log`, `console.debug`, `print()`, `debugger`, `breakpoint()`) unless logging is part of the task.
- Document *why*, not *what*; avoid narrating obvious code.

## 2. Eliminate Dead Code
- Remove any unused imports, abandoned helpers, temporary variables, or unreachable branches introduced during retries.

## 3. Never Swallow Errors Silently
- Never leave an empty `catch` / `except` block.
- Do not catch an error and silently return a bare fallback (`null`, `undefined`, `false`, `[]`, `{}`) unless requested; propagate, wrap and rethrow, or log/handle explicitly.

## 4. Reject Premature Abstractions
- Avoid single-use private interfaces/types, factory classes, or pass-through wrapper functions when direct code is clearer.
- Reuse existing utilities and patterns in the repository.

## 5. Never Fake Completion or Bypass Safety Checks
- Never add `@ts-ignore`, `eslint-disable`, bare `# type: ignore`/`# noqa`, `.skip()` on tests, or placeholder `TODO`/`NotImplementedError` stubs to silence errors or fake passing work.
- Avoid `as any` in production code; prefer `unknown` or proper types unless crossing an untyped third-party boundary or writing test mocks.

## 6. Fix Flagged Issues Responsibly
- When The Gardener's `Stop` hook flags issues, fix genuine bugs directly. Only add `// gardener-ignore-next-line <rule-id>` (or `# gardener-ignore-next-line <rule-id>`) with a brief reason when strictly intentional.
```

---

### Layer 2: Automatic Gate (`hooks.json`)

#### Exact `hooks.json` Specification

```json
{
  "the-gardener": {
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
   - Exported automatically by Antigravity for installed plugins (`~/.gemini/config/plugins/the-gardener`).
   - May be `undefined` when loaded directly from `.agents/plugins/` or local test harnesses. Code MUST fall back cleanly to `path.join(os.tmpdir(), "agy-gardener-cache")` (or disable persistence gracefully) if `process.env.PLUGIN_DATA` is unset.

#### `Stop` Hook Stdin/Stdout Contract & Infinite-Loop Prevention

```mermaid
sequenceDiagram
    participant Agy as Antigravity Executor
    participant Hook as dist/gardener.mjs --hook stop
    participant Git as Git + Zero-WASM Scanner
    participant Data as PLUGIN_DATA State

    Agy->>Hook: stdin JSON (cwd, terminationReason, fullyIdle, continuationActive, transcriptPath, lastUserInput, conversationId, executionNum)
    alt terminationReason != "NO_TOOL_CALL" OR fullyIdle == false
        Hook-->>Agy: exit 0 -> stdout {} (allow stop immediately)
    else continuationActive == true and maxStopRetries <= 1
        Hook-->>Agy: exit 0 -> stdout {} (secondary fast-path)
    else Check Turn Activity / Dirty-Tree Guard
        Hook->>Data: Read stop-state.json (turnKey attempts & last diffHash)
        Hook->>Hook: Inspect transcriptPath for file-mutating tool calls since last user message
        alt No file-editing tool call this turn
            Hook-->>Agy: exit 0 -> stdout {} (skip read-only Q&A turn on dirty tree)
        else Agent edited files (or transcriptPath unavailable)
            Hook->>Git: Inspect git diff + untracked files in stdin.cwd
            Git-->>Hook: Findings[] + diffHash (diff + sorted untracked files)
            alt No blocking findings OR turn attempts >= maxStopRetries OR diffHash unchanged
                Hook-->>Agy: exit 0 -> stdout {} (allow stop)
            else Blocking findings present
                Hook->>Data: Record (conversationId, turnKey, executionNum, diffHash, attempts)
                Hook-->>Agy: exit 0 -> stdout { decision: "continue", reason: "Check Report..." }
                Agy->>Agy: Inject reason as system message -> Agent fixes flagged issues
            end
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

**Turn Activity / Dirty-Tree Hijacking Guard:**
Before returning `decision: "continue"`, `src/hooks/stop.ts` verifies that the agent actually edited files during this turn so read-only Q&A turns never trigger unprompted edits on the user's pre-existing uncommitted changes:
1. Inspect `input.transcriptPath` (when present) to confirm at least one file-mutating tool call occurred since the last user message, **and/or**
2. Compare the current workspace `diffHash` against the last recorded `diffHash` in `PLUGIN_DATA/stop-state.json`—if no file-writing tool ran or the diff hash is unchanged from before the turn, return `{}` immediately.

**Three-Layer Infinite-Loop Protection:**
1. **Gate 1 — Termination Reason & Idle Gate:** Return `{}` immediately if `terminationReason !== "NO_TOOL_CALL"` (covering `"USER_CANCELED"`, `"ERROR"`, `"MAX_INVOCATIONS"`, `"MAX_FORCED_INVOCATIONS"`, `"MAX_TOKEN_BUDGET_EXCEEDED"`, `"TERMINAL_*"`, or `"INJECTED_RESPONSE"`) **or** `input.fullyIdle === false` (avoids firing while background subagents are still running).
2. **Gate 2 — Mandatory Turn-Scoped `PLUGIN_DATA/stop-state.json` Retry & Diff-Hash Guard:** Do **not** restrict `stop-state.json` to `maxStopRetries > 1`, and do **not** key retry counts solely by `conversationId` (which would permanently silence Gardener on Turn 2+ after blocking once on Turn 1). Always derive a **turn-scoped key** (`turnKey` = `conversationId` + transcript user-message count when `transcriptPath` is readable, falling back to `conversationId` + SHA-256 hash of `lastUserInput`) and record `{ conversationId, turnKey, executionNum, diffHash, attempts }` in `PLUGIN_DATA/stop-state.json` even at the default `maxStopRetries: 1` (because `continuationActive` can remain `false` across forced continuations in current `agy` builds). If `attempts >= maxStopRetries` for the current `turnKey` or `diffHash` is unchanged from the last block, return `{}` immediately.
3. **Gate 3 — `continuationActive` Secondary Check:** Keep `if (input.continuationActive === true && maxStopRetries <= 1) return {}` strictly as a secondary fast-path, never as the sole loop guard.

**Exact `Stop` Hook Output Examples (Always Exit Code `0`):**
- **Allow stop (clean diff, skipped, or fail-open error):**
  ```json
  {}
  ```
- **Block stop and request cleanup:**
  ```json
  {
    "decision": "continue",
    "reason": "The Gardener detected 2 blocking issues in your current git diff:\n\n  [ERROR] src/auth.ts:18  anti-cheating/safety-suppression — Newly added `@ts-ignore` bypasses type safety\n  [ERROR] src/auth.ts:42  silent-errors/empty-catch — Empty catch block swallows exceptions\n\nWarnings (informational):\n  [WARN]  src/auth.ts:27  diff-bloat/stray-debug-log — Stray `console.log` in changed lines\n  [WARN]  src/auth.ts:55  silent-errors/swallowed-error — Catch block silently returns `null` without logging or rethrowing\n\nPlease fix the blocking [ERROR] items (or add `// gardener-ignore-next-line <rule-id>` with a brief justification if strictly intentional), then finish your response."
  }
  ```

---

### Analyzer Engine Deep Dive (`src/`)

#### 1. Git Diff Scoping (`src/git/`)

All Git commands execute via `child_process.execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 10 * 1024 * 1024 })` (argument arrays—never shell interpolation) with `-c core.quotepath=false` so UTF-8 paths are preserved on Windows and Unix.

| Mode | Git Commands Executed | What Lines Are Scanned |
| :--- | :--- | :--- |
| **Default (`Stop` hook & `check`)** | 1. `git rev-parse --show-toplevel` (confirm git repo; if fails -> exit cleanly with 0 findings)<br>2. `git diff -U0 --no-color HEAD` (covers both staged + unstaged edits against `HEAD`; if unborn `HEAD` with no commits yet, falls back to `git diff --cached -U0` + `git diff -U0`)<br>3. `git ls-files --others --exclude-standard` (newly created untracked files) | Only **added/modified line ranges** (`newStart..newEnd`) in changed files, plus all lines of untracked new files. Untouched legacy lines are never reported! |

**Full Workspace `diffHash` Computation (`src/git/diff.ts`):**
- `diffHash` is computed as a SHA-256 hash over **both** the raw `git diff HEAD` output (or `git diff --cached` + `git diff` on an unborn `HEAD`) **and** the lexicographically sorted relative paths + UTF-8 file contents of all filtered untracked files (`git ls-files --others --exclude-standard`).
- Including untracked files guarantees that creating or editing brand-new files always produces a distinct, non-empty `diffHash` for both the Dirty-Tree Guard and `stop-state.json` deduplication.

**Built-in Noise & Safety Filters (`src/git/filter.ts`):**
- Always skip deleted files, symlinks, binary files (detected via null-byte check in first 8 KB or Git binary diff marker), and files exceeding `maxFileSizeKb` (default `250 KB`).
- Default ignore globs (overridable in `.gardener.json`):
  - Lockfiles: `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lockb`, `poetry.lock`, `Cargo.lock`, `go.sum`
  - Generated / vendor dirs: `node_modules/**`, `dist/**`, `build/**`, `.next/**`, `out/**`, `coverage/**`, `vendor/**`, `__pycache__/**`, `.venv/**`
  - Minified / generated assets: `**/*.min.*`, `**/*.bundle.*`, `**/*.generated.*`, `**/*.d.ts`, `**/*.snap`
- Large diff cap: if a single diff touches more than `maxChangedFiles` (default `50`, e.g., a massive rebase or branch merge), skip automatic `Stop` hook analysis with a stderr warning so the user is never stalled.

#### 2. Zero-WASM Comment/String-Aware Scanner Architecture (`src/scanner/`)

| Approach | Bundle & Install Footprint | Runtime Speed | Language Coverage | Packaging & Reliability |
| :--- | :--- | :--- | :--- | :--- |
| **Option A (Selected): Zero-Dependency Extension-Aware Comment/String Lexer + Block Scanner** | Single file `dist/gardener.mjs` (**~50 KB**), zero binaries | **< 50ms** total (Node startup ~25ms + `git diff` ~15ms + scan ~5ms) | **All languages** out of the box (extension-aware comment syntax, C-style braces, Python indentation) | Zero external runtime files, zero platform-specific path quirks, zero native/binary load failures. |
| **Option B: Pure-JS Language Parser (`@babel/parser`)** | Single file ~500 KB | ~30–60ms cold start | TS, TSX, JS, JSX only (no Python/Go/Rust) | Extra parser maintenance and single-ecosystem lock-in. |
| **Option C: TypeScript Compiler API (`typescript`)** | Single file ~3.6 MB minified | ~90–140ms cold start | TS, TSX, JS, JSX only | Heavy parse overhead on every `Stop` hook invocation. |

**Selected v1.0 Architecture (Option A):**
- **`src/scanner/lexer.ts`** uses a **stack-based state machine** (never flat boolean flags) with extension-aware syntax rules so language-specific literals, operators, and nested interpolations never corrupt tokenization or brace tracking:
  - **Extension-aware comment syntax:**
    - **C-style (`//` and `/* ... */`):** `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.go`, `.rs`, `.java`, `.kt`, `.cs`, `.c`, `.cpp`, `.h`, `.hpp`, `.swift`, `.dart`, `.scala` — guarantees JS/TS private fields (`#token`) and Rust attributes (`#[derive(...)]`) are treated as code, never comments.
    - **Hash-style (`#` and Python docstrings):** `.py`, `.pyi`, `.rb`, `.sh`, `.bash`, `.zsh`, `.yml`, `.yaml`, `.toml` — guarantees Python floor division (`a // b`) is treated as code, never a comment.
    - **Both (`//`, `/* ... */`, and `#`):** `.php`.
  - **JS/TS template literals (`.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`):** Maintain a mode stack (`template` <-> `expr` with per-frame `braceDepth`) so `${ { a: 1 } }` and nested templates (`` `outer ${`inner ${x}`}` ``) close each interpolation at the exact matching `}` without corrupting outer brace depth.
  - **JS/TS regex literals:** Use a previous-significant-token heuristic—treating `/` as a regex literal start after start-of-file, operators/delimiters (`(`, `[`, `{`, `,`, `;`, `:`, `=`, `!`, `?`, `&`, `|`, `^`, `~`, `+`, `-`, `*`, `%`, `<`, `>`), or value-expecting keywords (`return`, `throw`, `case`, `in`, `of`, `typeof`, `void`, `delete`, `await`, `yield`, `new`, `else`, `do`)—while honoring `\.` escapes and `[...]` character classes (e.g., `/https?:\/\//`, `/[}]/`), and bailing out safely back to code at an unescaped newline.
  - **Go raw strings (`.go`):** Backtick strings (`` `...` ``) have zero escape handling (`\` is literal, so `` `\` `` closes immediately) and no `${...}` interpolation.
  - **Rust raw strings & lifetimes (`.rs`):** Handle `r"..."` and `r#"..."#` (matching exact `#` delimiter counts, no escape handling) and distinguish lifetime annotations (`'a`, `'static`) from character literals (`'a'`, `'\n'`).
  - **C# verbatim strings (`.cs`):** Handle `@"..."` where doubled `""` escapes a quote and `\` is literal.
  - **Structured token emission:** Masks string literals, regex literals, and comments out of `codeLines`, **and** emits structured `commentTokens: TokenSpan[]` and `stringTokens: TokenSpan[]` (each with 1-based `line`, `col`, and raw `text`). This lets `anti-cheating/*` match comment directives (`@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `# type: ignore`, `# noqa`, `// TODO: implement`) strictly inside real comments and inspect `throw new Error("TODO...")` messages inside real string literals without false positives.
- **`src/scanner/blocks.ts`** extracts structural blocks from tokenized lines using brace-depth tracking (C-style languages) and indentation tracking (Python): `catch`/`except` blocks (statements, comments, fallback returns) and function/class headers (for `@abstractmethod`/`ABC`/`Protocol` and empty `TODO`-only stub detection). **Brace-desync fail-open guard:** If net brace depth ever drops below `0` or ends non-zero at EOF, `blocks.ts` sets `braceDesynced: true` on `ScannedFile` and fails open by skipping brace-dependent block rules (`silent-errors/empty-catch`, `silent-errors/swallowed-error`, and empty-body `anti-cheating/unimplemented-stub`) for that file.
- Both modules output a clean normalized `ScannedFile`:

```ts
export interface TokenSpan {
  line: number; // 1-based start line
  col: number;  // 1-based start column
  text: string; // Raw comment or string literal text
}

export interface ScannedFile {
  filePath: string;
  syntaxFamily: "brace" | "python" | "generic";
  lines: string[];
  codeLines: string[];            // Same line indices as `lines`, with strings, regexes & comments masked out
  commentTokens: TokenSpan[];     // Real comments (for @ts-ignore, eslint-disable, # type: ignore, # noqa, TODO stubs)
  stringTokens: TokenSpan[];      // Real string literals (for throw new Error("TODO..." / "Not implemented..."))
  commentOnlyLines: Set<number>;  // 1-based line numbers containing only non-doc inline comments
  docCommentLines: Set<number>;   // 1-based line numbers inside JSDoc / TSDoc / Python docstrings
  braceDesynced: boolean;         // True if net brace depth dropped < 0 or ended != 0 at EOF (fails open on block rules)
  catchBlocks: CatchBlock[];      // startLine, endLine, bodyCodeLines, hasLogOrRethrow, bareFallbackReturn
  functionBlocks: FunctionBlock[];// startLine, endLine, name, bodyCodeLines, isAbstractOrProtocol
}
```

- Because rules operate on `ScannedFile`, **all 9 deterministic v1.0 scanner rules work across every major language automatically** in `<50ms`, while semantic guardrails run proactively in Layer 1 (`rules/AGENTS.md`).

#### 3. Exact v1.0 Rule Catalog

##### A. Local Deterministic Scanner Rules (9 v1.0 Rules — `dist/gardener.mjs`)

Every scanner rule only emits findings on **lines/blocks intersecting the changed line ranges**.

| Rule ID | Category | Default Severity | Detection Logic | False-Positive Mitigations |
| :--- | :--- | :--- | :--- | :--- |
| `silent-errors/empty-catch` | Silent Errors | **`error`** | `catch` block (brace languages) or `except` block (Python) intersecting changed lines contains zero executable statements (or only `pass` / `...` / comments without an intentional ignore tag). | Allows explicit `// gardener-ignore-next-line silent-errors/empty-catch` or comment containing `intentional` / `expected` (configurable via `allowCommentedCatch: false` default). |
| `silent-errors/swallowed-error` | Silent Errors | **`warn`** | `catch`/`except` block intersecting changed lines only returns a bare literal fallback (`null`, `undefined`, `false`, `[]`, `{}`, `None`, `""`) without logging, rethrowing, or calling an error reporter. | Skips if catch body contains any call matching logger/reporter patterns (`console.warn`, `console.error`, `logger.*`, `logging.*`, `captureException`, `throw`/`raise`), or if enclosing function name starts with `tryParse`/`safe`/`isValid`. |
| `diff-bloat/stray-debugger` | Diff Bloat | **`error`** | Newly-added `debugger` statement (TS/JS) or `breakpoint()` / `pdb.set_trace()` call (Python) in executable `codeLines`. | Lexer strips comments and string literals; always flags active debugger breakpoints in changed lines. |
| `diff-bloat/stray-debug-log` | Diff Bloat | **`warn`** | Newly-added `console.log`, `console.debug` (TS/JS) or `print(` (Python) in executable `codeLines`. | Automatically disabled in test files (`*.test.*`, `*.spec.*`, `tests/**`), CLI entrypoints (`cli.*`, `bin/**`, `scripts/**`), and allows `console.error`/`console.warn`. |
| `diff-bloat/excessive-comment-churn` | Diff Bloat | **`warn`** | A newly-added code hunk with `>= 12` added lines where `> 60%` of added lines are inline comments (classic AI "narrating every line" bloat). | Excludes JSDoc/TSDoc (`/** ... */`), Python module/function docstrings (`"""..."""`), license headers, and Markdown/docs files. |
| `anti-cheating/safety-suppression` | AI Anti-Cheating | **`error`** | Newly-added comment-based type/lint bypasses matched strictly inside `commentTokens` on changed lines: `@ts-ignore`, `@ts-expect-error` (without a trailing explanation comment), `eslint-disable`, `# type: ignore` (without specific error code/comment), and `# noqa` (bare). | Allows `@ts-expect-error <reason>` with a trailing explanation (especially in test files), allows `# type: ignore[code]` with a specific error code or justification, and never fires on directives quoted inside `stringTokens`. |
| `anti-cheating/unsafe-type-cast` | AI Anti-Cheating | **`warn`** | Newly-added `as any` casts in executable `codeLines` (`.ts`/`.tsx`). | Automatically skipped in test and mock files (`*.test.*`, `*.spec.*`, `tests/**`, `**/__mocks__/**`) and ignored inside comments and `stringTokens`. |
| `anti-cheating/skipped-test` | AI Anti-Cheating | **`error`** | Newly-added skipped tests in changed lines (`codeLines`): `it.skip(`, `test.skip(`, `describe.skip(`, `xit(`, `xdescribe(`, `@pytest.mark.skip`, `@unittest.skip`. | Ignores conditional skips with an explicit runtime predicate (e.g., `@pytest.mark.skipif(...)` or `it.skipIf(...)`) and occurrences inside `stringTokens` or comments. |
| `anti-cheating/unimplemented-stub` | AI Anti-Cheating | **`error`** | Newly-added placeholder stubs in changed lines: `throw new Error(...)` paired with `"TODO..."` / `"Not implemented..."` in `stringTokens`, `raise NotImplementedError` in `codeLines`, or bare `// TODO: implement` in `commentTokens` inside an otherwise empty function body. | Allows `raise NotImplementedError` inside `@abstractmethod`, `ABC`, or `Protocol` classes/interfaces, and ignores normal `TODO` comments inside non-empty implemented functions. |

##### B. Proactive Guardrails (`rules/AGENTS.md` Only)

These concerns require cross-file or semantic judgment and are steered proactively by `rules/AGENTS.md` while the agent edits code (not enforced by the local `Stop` hook scanner):

| Check ID | Category | Enforced By | What the Agent Avoids Proactively |
| :--- | :--- | :--- | :--- |
| `dead-code/unused-import` | Dead Code | `rules/AGENTS.md` | Newly-added or orphaned imports with zero references in the edited file (ignoring side-effect imports and re-exports). |
| `dead-code/unused-symbol` | Dead Code | `rules/AGENTS.md` | Newly-added private helpers, classes, or variables abandoned during multi-turn retries (never flagging public routes, fixtures, or exported APIs). |
| `over-engineering/single-use-type` | Over-Engineering | `rules/AGENTS.md` | Newly-added non-exported trivial interfaces/type aliases referenced only once where an inline type is clearer. |
| `over-engineering/pass-through-wrapper` | Over-Engineering | `rules/AGENTS.md` | Newly-added private wrapper functions/methods that only forward arguments verbatim without validation, transformation, or error handling. |
| `diff-bloat/oversized-function` | Diff Bloat | `rules/AGENTS.md` | Newly-added functions exceeding ~60 non-blank lines where decomposing along a cohesive boundary clearly improves readability. |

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
  "enabled": true,
  "blockOn": "error",
  "maxStopRetries": 1,
  "ignore": [
    "scripts/one-off/**",
    "src/legacy/**"
  ],
  "limits": {
    "maxChangedFiles": 50,
    "maxFileSizeKb": 250,
    "maxCommentRatio": 0.6
  },
  "rules": {
    "silent-errors/empty-catch": "error",
    "silent-errors/swallowed-error": "warn",
    "diff-bloat/stray-debugger": "error",
    "diff-bloat/stray-debug-log": "warn",
    "diff-bloat/excessive-comment-churn": "warn",
    "anti-cheating/safety-suppression": "error",
    "anti-cheating/unsafe-type-cast": "warn",
    "anti-cheating/skipped-test": "error",
    "anti-cheating/unimplemented-stub": "error"
  }
}
```

*Each scanner rule accepts `"error" | "warn" | "off"`. Invalid `.gardener.json` files log a single warning to `stderr` and fall back to safe defaults (never crashing the Stop hook).*

#### 5. Unified CLI Interface (`dist/gardener.mjs`)

| Invocation | Used By | Behavior & Exit Code |
| :--- | :--- | :--- |
| `node ./dist/gardener.mjs --hook stop` | `hooks.json` (`Stop`) | Reads Stop JSON from `stdin`; writes `{}` or `{"decision":"continue","reason":"..."}` to `stdout`. Always exits `0`. |
| `node ./dist/gardener.mjs check [--cwd <dir>] [--format text\|json] [--ci]` | Manual terminal & CI checks | Runs the diff scanner manually in a terminal or CI; prints formatted Check Report (or JSON); exits `0` if clean/warn-only, `1` if `--ci` and errors found. |

**Standard Check Report Output Format (`src/report/formatter.ts`):**

```text
The Gardener Check (2 changed files, 48 added lines — 18ms)

  src/auth.ts
    18:5   [ERROR] anti-cheating/safety-suppression Newly added `@ts-ignore` bypasses type safety
    42:5   [ERROR] silent-errors/empty-catch        Empty catch block swallows errors silently
    27:5   [WARN]  diff-bloat/stray-debug-log       Stray `console.log` in changed lines

  src/session.ts
    55:5   [WARN]  silent-errors/swallowed-error    Catch block silently returns `null` without logging or rethrowing

Summary: 2 errors, 2 warnings
```

---

## 6. How Updates Work for Existing Users

> [!IMPORTANT]
> **Verified CLI Fact:** `agy plugin` currently provides `list`, `import`, `install`, `uninstall`, `enable`, `disable`, `validate`, and `link`—there is **no `agy plugin update`** subcommand today. The update strategy below is designed explicitly around Antigravity's real runtime behavior across all install channels.

### Update Flows by Installation Channel

| User Channel | How Updates Happen | User Action Required | Preserves `config.json` & User Prefs? |
| :--- | :--- | :--- | :--- |
| **1. GitHub Direct Install (v1.0 Launch)** | Re-installing pulls the latest commit + prebuilt `dist/` from GitHub into `~/.gemini/config/plugins/the-gardener`. | Run:<br>`agy plugin install https://github.com/JohnLloydCanoy/the-gardener`<br>*(Note: verify during Phase 1 whether `install` overwrites in-place; if `agy` rejects duplicate installs, use `agy plugin uninstall the-gardener && agy plugin install https://github.com/JohnLloydCanoy/the-gardener` and document that exact command everywhere.)* | **Yes** — Antigravity stores enable/disable state in `~/.gemini/config/config.json`, never inside the plugin folder. |
| **2. Antigravity Marketplace (Post-v1.0 Partner Listing)** | Antigravity detects bumped `version` in `plugin.json` and automatically syncs updates between the Antigravity App and Antigravity CLI, replacing the read-only `~/.gemini/config/plugins/the-gardener` folder. | **Zero manual steps** (automatic background sync on version bump). | **Yes** — `config.json` and `$PLUGIN_DATA` persist across upgrades. |
| **3. Team / Project-Scoped (`.agents/plugins/the-gardener`)** | Standard repository VCS workflow. | Maintainer runs `git submodule update --remote .agents/plugins/the-gardener` (or updates the vendored folder from a tagged commit) and pushes; teammates get updates via `git pull`. | **Yes** — team config lives in `.gardener.json` and `config.json`. |
| **4. Local Contributor Clone** | Local rebuild in linked repo. | `git pull && npm install && npm run build` *(linked installs pick up rebuilt `dist/` automatically without reinstalling)* | **Yes** |

### Zero-Breakage Upgrade & Migration Guarantees

1. **Read-Only `$PLUGIN_ROOT` vs Writable `$PLUGIN_DATA`:**
   - Never write cache/state inside `$PLUGIN_ROOT` (Antigravity replaces `$PLUGIN_ROOT` on update and treats it as read-only).
   - Store only disposable, rebuildable state in `$PLUGIN_DATA` (`stop-state.json`), tagged with `cacheVersion: 1`. If a future version changes cache structure or `$PLUGIN_DATA` is wiped on uninstall, The Gardener recreates it silently.
2. **Forward-Compatible `.gardener.json`:**
   - Unknown keys in `.gardener.json` (e.g., from a newer teammate's config when another teammate is on an older version) are safely ignored via Zod `.passthrough()` / gentle warning rather than throwing validation errors.
   - Explicit `schemaVersion` and `LEGACY_RULE_ALIASES` migration machinery are deferred to the Post-v1.0 Backlog (`v1.1+` / `v2.0`) until a breaking schema or rule rename is actually needed.
3. **SemVer Stability Contract:**
   - `PATCH` (`1.0.x`): Bug fixes, false-positive reductions, scanner refinements. Never tightens blocking behavior.
   - `MINOR` (`1.x.0`): New languages and new rules. New rules **always launch at `"warn"` severity** by default so existing users' workflows are never suddenly blocked after an update.
   - `MAJOR` (`2.0.0`): Breaking `.gardener.json` schema changes or promoting rules to default `"error"`.
4. **Version Lockstep & Release Hygiene:**
   - `scripts/check-version-sync.mjs` runs in CI to guarantee `package.json.version === plugin.json.version`.
   - Every v1.0 release updates `CHANGELOG.md` and creates a plain GitHub tag release (`vX.Y.Z`) with `CHANGELOG.md` notes.

---

## 7. Production Polish, Quality Gates & Roadmap

### Performance Budget & Fail-Open Safety

Hooks execute synchronously in Antigravity's agent loop. Slow or brittle hooks destroy developer trust.

- **Target Latency:**
  - Session startup overhead: **0ms** (no startup hook registered).
  - `Stop` hook (typical 1–10 file diff): **< 50ms** total (Node startup ~25ms + `git diff` ~15ms + zero-WASM comment/string-aware scanner ~5ms).
  - **Hard Internal Deadline:** `4,000ms` internal budget inside the `10s` `hooks.json` timeout. If remaining budget runs low while iterating files, stop scanning further files and report already-collected findings (or allow stop cleanly).

| Failure / Edge Scenario | Fail-Open Behavior | Exit Code & Stdout |
| :--- | :--- | :--- |
| Workspace is not a Git repository | Skip diff analysis silently. | `0` -> `{}` |
| `git` binary missing from `PATH` | Log one-line hint to `stderr`, skip check. | `0` -> `{}` |
| Syntax error or unbalanced braces in user file | Stack-based lexer handles partial syntax safely; if `blocks.ts` detects `braceDesynced: true` (negative or non-zero EOF brace balance), it fails open by skipping brace-dependent block rules (`empty-catch`, `swallowed-error`, empty-body `unimplemented-stub`) for that file. | `0` -> valid JSON |
| Corrupt `.gardener.json` | Log warning to `stderr`, fall back to built-in defaults. | `0` -> valid JSON |
| Unhandled exception or file I/O failure | Top-level `try/catch` logs diagnostic to `stderr` and fails open—**never traps the agent or user**. | `0` -> `{}` |
| Massive diff (`> maxChangedFiles`) | Log skip note to `stderr`, allow stop. | `0` -> `{}` |
| Unborn Git repo (`git init` with 0 commits) | Fallback to `git diff --cached` + untracked files seamlessly. | `0` -> valid JSON |
| Read-only Q&A turn on a dirty working tree | Turn Activity / Dirty-Tree Guard detects no file-mutating tool calls (or unchanged pre-turn `diffHash`) and skips diff analysis. | `0` -> `{}` |

### Privacy & Security

- **100% Local Static Analysis:** Source code, file names, and diffs **never** leave the user's machine. Zero telemetry, zero analytics, zero LLM API calls from the analyzer.
- **Zero Network Surface (100% Offline):** v1.0 makes **zero** outbound network requests, ships zero network code, and spawns no detached background processes—every hook and CLI command runs 100% offline.
- **Command Injection Immunity:** All `git` invocations use `execFileSync("git", [...args])` with explicit `--` path separators—never shell string concatenation.

### CI/CD Workflows (`.github/workflows/`)

**`ci.yml` (runs on every push & PR across `ubuntu-latest` and `windows-latest`):**
1. `npm ci`
2. `npm run typecheck` (`tsc --noEmit`)
3. `npm test` (`vitest run` — unit + hook integration tests)
4. `npm run build` (`node scripts/build.mjs`)
5. **Committed `dist/` Freshness Check:** `git diff --exit-code dist/` (fails PR if contributor changed `src/` without rebuilding `dist/gardener.mjs`!)
6. **Manifest & Version Sync Check:** `node scripts/check-version-sync.mjs` + validate `plugin.json` against the official Antigravity plugin JSON schema and validate `hooks.json` structure.

*(For v1.0, releases use plain GitHub tag releases (`vX.Y.Z`) with `CHANGELOG.md` notes—no `.zip` packaging workflow is needed since `agy plugin install <github-url>` clones the repo directly.)*

---

### Phased Implementation Roadmap

#### Phase 1 — Plugin Scaffold, Rules & Validation (MVP Shell)
- Delete `hook.json` and the entire `skills/` directory; add `plugin.json`, `hooks.json`, `assets/logo.svg`, `LICENSE`, `CONTRIBUTING.md`, `.gitignore`, `package.json`, `tsconfig.json`.
- Author `rules/AGENTS.md` (<2.2 KB).
- Build a stub `src/cli.ts` + `scripts/build.mjs` producing a working `dist/gardener.mjs` that passes `Stop` stdin/stdout round-trips.
- **Exit Criteria:** `agy plugin validate --strict .` exits `0` with 0 errors and 0 warnings; `agy plugin link .` succeeds; verify in-place re-install vs `uninstall && install` behavior on `agy`.

#### Phase 2 — Git Diff Engine, Zero-WASM Scanner, Core Rules & Stop Hook
- Implement `src/git/` (staged + unstaged + untracked + full `diffHash` covering untracked files + filters + Windows path normalization).
- Implement `src/scanner/` (`lexer.ts` stack-based state machine handling extension-aware comments, JS/TS regex literals + nested template literals, Go/Rust/C# raw strings + Rust lifetimes, exposing `codeLines`, `commentTokens` & `stringTokens`; plus `blocks.ts` brace/Python-indent block extractor with the `braceDesynced` fail-open guard).
- Implement all 9 deterministic scanner rules across `silent-errors.ts`, `diff-bloat.ts`, and `anti-cheating.ts`.
- Implement `src/hooks/stop.ts` with `terminationReason`/`fullyIdle` gate, Turn Activity / Dirty-Tree Guard (`transcriptPath` + pre-turn `diffHash`), turn-scoped `stop-state.json` retry & diff-hash loop guard (`turnKey` = `conversationId` + user-message count / `lastUserInput` hash, with `continuationActive` secondary fast-path), and `src/report/formatter.ts`.
- **Exit Criteria:** All unit + fixture tests pass; `Stop` hook blocks seeded bugs/issues in a temp git repo and completes in `<50ms`.

#### Phase 3 — Config, Suppressions & Standalone `check` CLI
- Implement `.gardener.json` Zod loader (`src/config/`) and inline/file suppressions (`src/rules/suppressions.ts`).
- Implement the standalone `check` CLI command (`--cwd`, `--format text|json`, `--ci`) for terminal and CI usage.
- **Exit Criteria:** Full integration suite green on Windows & Linux; config, suppression, standalone `check` CLI, and fail-open tests pass.

#### Phase 4 — Docs, CI & `v1.0.0` Release
- Finalize `README.md`, `how-to-use.md`, and `CHANGELOG.md` (with verified install/update commands).
- Add `.github/workflows/ci.yml`.
- End-to-end live verification inside an `agy` session, create plain GitHub tag release `v1.0.0` with `CHANGELOG.md` notes, and verify fresh install via `agy plugin install https://github.com/JohnLloydCanoy/the-gardener`.

#### Post-v1.0 Backlog (`v1.1+` & `v2.0`)
- **v1.1:** Submit to **Antigravity Marketplace** (`antigravity-plugins-partners`); add optional repo-linter passthrough (`biome` / `eslint` / `ruff` filtered to changed lines); add an optional single `/gardener` slash command (only if users request manual in-chat diff checks); add optional lazy update notifier inside the standalone `check` CLI; add a config-init helper to scaffold `.gardener.json` and publish `schemas/gardener.schema.json`; add automated `.zip` release packaging (`.github/workflows/release.yml`).
- **v1.2:** Cross-file unused export detection within the diff (`--cross-file`); optional `PreInvocation` diff-drift warning when a task grows unexpectedly large.
- **v2.0:** Project-local custom rule definitions in `.gardener.json`; `schemaVersion` & `LEGACY_RULE_ALIASES` config migration support; interactive MCP App diff-hygiene dashboard view.

---

## 8. Verification Plan

### Automated Verification Suite (`npm test` + CLI Validation)

1. **Manifest & Plugin Validation:**
   ```bash
   agy plugin validate --strict .
   node scripts/check-version-sync.mjs
   ```
2. **Unit Tests (`tests/unit/` via Vitest):**
   - `diff-parser.test.ts`: hunk line-range math, renamed files, untracked files, `diffHash` changes when untracked files are added/edited, Windows CRLF & backslash paths, unborn `HEAD`.
   - `scanner.test.ts`: extension-aware comment lexing (confirming Python `a // b`, JS/TS `#privateField`, and Rust `#[derive(Debug)]` are kept as code rather than misclassified as comments), `commentTokens`/`stringTokens` span extraction, brace/Python-indent block extraction, plus dedicated multi-language torture-test fixtures:
     - **JS/TS regex literals** containing `//`, `}`, `'`, `"`, and `[...]` character classes (e.g., `/https?:\/\//`, `/[}]/`, and division vs regex disambiguation like `const x = a / b / c;`).
     - **Nested JS/TS template literals** with object braces inside interpolations (e.g., `` `outer ${ { a: 1 } } ${`inner ${ { b: "}" } }`}` ``) inside and around `try/catch` blocks.
     - **Go backtick raw strings** containing backslashes, quotes, and braces (`` `\` ``, `` `}` ``, `` `catch (e) {}` ``).
     - **Rust raw strings & lifetimes** (`r#"}"#`, `r##"/* not a comment */"##`, and lifetime annotations like `fn foo<'a>(x: &'a str)` vs char literals `'a'`/`'\n'`), plus **C# verbatim strings** (`@"..."` with `""` quote escaping).
     - **Brace-desync fail-open behavior:** unbalanced `{` or `}` sets `braceDesynced: true` and suppresses brace-dependent block findings (`empty-catch`, `swallowed-error`, empty-body `unimplemented-stub`) without throwing.
   - `rules/*.test.ts`: positive + negative (anti-false-positive) test fixtures for all 9 deterministic scanner rules across multiple languages (e.g., verify directives inside `stringTokens` never fire, `@ts-expect-error <reason>`, conditional skips, `NotImplementedError` on `@abstractmethod`/`ABC`, `console.error`, test files are **not** falsely flagged, and `as any` emits a `warn` in production `.ts` files while being skipped completely in `*.test.ts` and `**/__mocks__/**` files).
   - `suppressions.test.ts`: `gardener-ignore-next-line` (single rule, multi-rule, with reason) and `gardener-ignore-file`.
   - `config-loader.test.ts`: defaults, rule overrides, invalid JSON fallback, unknown-key forward compatibility.
3. **Hook & CLI Integration Tests (`tests/integration/`):**
   - `stop-hook.test.ts`:
     - Spawn `node ./dist/gardener.mjs --hook stop` against a temporary git repo with seeded bugs/issues -> assert exit code `0`, valid JSON stdout with `decision === "continue"`, and `<150ms` CI wall time (`<50ms` local).
     - Seed only a `warn`-severity `as any` cast in a production `.ts` file -> assert `--hook stop` exits `0` with `{}` (does **not** block by default).
     - Seed a brand-new untracked file containing an empty `catch` -> assert `diffHash` is non-empty and `--hook stop` blocks cleanly on call 1 and allows on call 2.
     - Calling `--hook stop` twice in a row on the same turn & dirty diff with `"continuationActive": false` blocks on call 1 and returns `{}` on call 2 via `PLUGIN_DATA/stop-state.json`.
     - **Turn-scoped retry budget:** After blocking once on Turn 1 (`lastUserInput: "Task A"`), editing a file on Turn 2 (`lastUserInput: "Task B"`, new `turnKey`) receives a fresh retry budget and blocks on new errors instead of being permanently silenced.
     - Re-run with `"continuationActive": true` -> assert stdout is `{}` (secondary fast-path).
     - Calling `--hook stop` with `"fullyIdle": false` -> assert stdout is `{}` immediately.
     - Re-run with `"terminationReason": "USER_CANCELED"` -> assert stdout is `{}`.
     - When a repo has pre-existing uncommitted issues but the turn's transcript contains no file-editing tool calls (or matches the pre-turn `diffHash`) -> assert `--hook stop` exits `0` with `{}` (dirty-tree hijacking protection).
     - Run against a non-git temp folder -> assert exit code `0` and stdout `{}` (fail-open).
   - `cli-commands.test.ts`:
     - Run `node ./dist/gardener.mjs check` against multi-language fixtures -> verify expected deterministic findings in both `--format text` and `--format json` output, and verify `--ci` exits `1` when errors exist and `0` when clean or warn-only.

### Manual End-to-End Verification Checklist (Live `agy` Session)

- [ ] Link locally via `agy plugin link .` (from a folder named `the-gardener`) and verify `agy plugin list --json` shows `the-gardener` enabled with `rules/AGENTS.md` and `hooks.json` (and zero skills).
- [ ] Start a new `agy` session in a sample TypeScript/Python git repo and ask the agent to write a helper containing an intentional empty `catch (e) {}` and `@ts-ignore` -> confirm the `Stop` hook intercepts once, injects the Check Report, and the agent fixes both issues cleanly without looping.
- [ ] Run `node ./dist/gardener.mjs check --cwd <sample-repo>` standalone in a terminal (with and without `--ci` / `--format json`) and confirm accurate findings and exit codes.
- [ ] Test `agy plugin disable the-gardener` -> confirm rules/hooks stop firing; run `agy plugin enable the-gardener` -> confirm reactivation.
- [ ] Push to GitHub and test fresh install on a clean profile via `agy plugin install https://github.com/JohnLloydCanoy/the-gardener`.
