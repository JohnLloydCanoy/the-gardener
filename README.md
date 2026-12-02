<p align="center">
  <img src="./assets/gardener/banner.svg" alt="THE GARDENER — version 1.0.0 — chibi gardener pruning a bonsai" width="912" />
</p>

<p align="center">
  <a href="./package.json"><img src="https://img.shields.io/badge/version-1.0.0-10B981?style=flat-square" alt="Version 1.0.0" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-E8B84B?style=flat-square" alt="License: MIT" /></a>
</p>

#  THE GARDENER

Just like a gardener tending your backyard, The Gardener checks your git diff before AI finishes—catching silent errors, safety bypasses, and debug bloat.

---

## Disclaimer

This plugin was originally built for personal use and workflow hygiene. You are completely free to download, use, modify, and share it for your own personal or commercial projects under the terms of the [MIT License](./LICENSE). It is provided as-is, without warranty of any kind—please review changes in your repository as part of your normal development workflow.

---

## Without vs. With The Gardener

<p align="center">
  <img src="./assets/gardener/stats-banner.svg" alt="Code feature benchmark comparing Without vs With The Gardener across silent errors, safety bypasses, debug bloat, and clean code pass rate" width="912" />
</p>

<p align="center">
  <img src="./assets/gardener/stats-highlights.svg" alt="100% of blocking errors caught vs 0% without gate, under 200ms scan latency with 0 npm dependencies and 74 of 74 tests passing" width="912" />
</p>

Two things the chart scopes explicitly: these numbers come from running `node ./dist/gardener.mjs` directly against the multi-language fixtures in [`tests/fixtures/`](./tests/fixtures) (`buggy.ts`, `buggy.py`, `buggy.go`, and `clean.ts` — 45 added lines) plus the [`74`-test Vitest suite](./tests) (`npm test`), **not** from a synthetic multi-task LLM token or cost study. All `9` deterministic defect cases (`2` silent errors, `4` safety bypasses, `3` debug bloat items) were caught (`7` blocking errors stopped by `--hook stop`, `2` warnings surfaced, `1` `gardener-ignore-next-line` respected), with `0` false positives on `clean.ts`.

The goal was never to nag on every turn or add heavy tooling. Subjective architecture guidance (unused imports, single-use wrappers, `<= 60`-line functions) stays lightweight in [`rules/AGENTS.md`](./rules/AGENTS.md) (`2.2 KB`), while the `Stop` hook deterministically blocks real silent errors, safety bypasses, and debug leftovers in `<200ms` — and fails open on read-only Q&A, `/plan` artifact turns, and non-Git folders.

--- 
## Requirements & Installation

- **Antigravity** (`agy` CLI, Antigravity App, or Antigravity IDE)
- **Node.js `>= 20.0.0`**
- **Git `>= 2.20`** *(non-Git folders skip diff checks cleanly)*

Install globally from GitHub (pre-bundled in `dist/gardener.mjs` — no build step required):

```bash
agy plugin install https://github.com/JohnLloydCanoy/the-gardener
```

Or run the one-time terminal installer (shows the full-color pixel banner + live progress bar while running `agy plugin install`):

```bash
# Install from GitHub with animated terminal banner
node assets/terminal/setup.mjs

# Or install/link from a local clone
node assets/terminal/setup.mjs --local
node assets/terminal/setup.mjs --link
```

### Managing the Plugin

```bash
# Temporarily pause or resume (uses canonical slug: the-gardener)
agy plugin disable the-gardener
agy plugin enable the-gardener

# Uninstall cleanly
agy plugin uninstall the-gardener
```

*(For team-wide repo setups, place or submodule this directory at `.agents/plugins/the-gardener/` or register it in `.agents/plugins.json`.)*

---

## How It Works

The Gardener is **always active** once installed and uses a two-layer approach (v1.0 ships **zero** slash commands / skills to keep your `/` menu clean):

1. **Always-On Rules ([`rules/AGENTS.md`](./rules/AGENTS.md)):** Guides the AI *while* writing code to keep diffs small, reuse existing helpers, avoid single-use wrappers and dead code, keep functions focused (`<= 60` lines), and handle errors explicitly.
2. **Automatic `Stop` Hook ([`hooks.json`](./hooks.json)):** Runs `node ./dist/gardener.mjs --hook stop` locally against your current `git diff` (staged, unstaged, and untracked files) right before the agent finishes:
   - Blocks (`decision: "continue"`) only on **`error`**-severity findings so the agent fixes them before handing the code back.
   - Never scans untouched legacy code, skips read-only Q&A and `/plan` artifact-only turns on dirty trees, caps retries per turn (`maxStopRetries: 1`), and fails open if `git` is missing or a file has unbalanced braces.

---




## Standalone CLI

You can also run The Gardener manually in any terminal or CI pipeline:

```bash
# Scan the current repository
node ./dist/gardener.mjs check

# Scan a target directory with JSON output and CI exit codes
node ./dist/gardener.mjs check --cwd path/to/repo --format json --ci
```

Exit codes: `0` when clean (or warn-only unless `"blockOn": "warn"`), `1` when `--ci` finds blocking issues, and `2` on invalid CLI arguments.

---

## Privacy & Contributing

- **100% Local & Offline:** Zero telemetry, zero network requests, and zero native/WASM dependencies — your code never leaves your machine.
- **Contributing:** See [CONTRIBUTING.md](./CONTRIBUTING.md) for local development (`agy plugin link .`), tests, and build instructions.
- **License:** [MIT](./LICENSE) © 2026 John Lloyd Canoy
