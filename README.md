<p align="center">
  <img src="./assets/gardener/banner.svg" alt="THE GARDENER — version 1.0.0 — chibi gardener pruning a bonsai" width="912" />
</p>

<p align="center">
  <a href="./plugin.json"><img src="https://img.shields.io/badge/version-1.0.0-10B981?style=flat-square" alt="Version 1.0.0" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-E8B84B?style=flat-square" alt="License: MIT" /></a>
</p>

# THE GARDENER

Just like a gardener tending your backyard, The Gardener gives your AI clear coding rules to keep every diff tight, clean, and free of silent errors, safety bypasses, and debug bloat.

---

## How It Works

The Gardener is a lightweight, **rules-only** Antigravity plugin — **zero** hooks, **zero** slash commands, and **zero** runtime dependencies.

Once installed, Antigravity automatically loads [`rules/AGENTS.md`](./rules/AGENTS.md) to guide the AI while it writes code:

- **Tight diffs:** Read surrounding code first, reuse existing helpers, and touch only what the task requires.
- **No dead code or bloat:** Delete unused imports, leftover variables, single-use pass-through wrappers, and stray `console.log` / `print()` / `debugger` statements.
- **Explicit error handling:** Never leave empty `catch`/`except` blocks or silently swallow errors into `null`, `undefined`, `false`, `[]`, `{}`, or `None`.
- **No safety bypasses:** Avoid `@ts-ignore`, `eslint-disable`, bare `# type: ignore`/`# noqa`, `.skip()` on tests, `TODO`/`NotImplementedError` stubs, and `as any` in production code.
- **Root-cause fixes:** Inspect callers before editing, validate untrusted input, never hardcode secrets, and fix bugs at the root instead of patching call sites.

---

## Requirements & Installation

- **Antigravity** (`agy` CLI, Antigravity App, or Antigravity IDE)

Install globally from GitHub:

```bash
agy plugin install https://github.com/JohnLloydCanoy/the-gardener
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

## Privacy, Contributing & Disclaimer

- **100% Static & Local:** Just a Markdown ruleset and plugin manifest — no scripts executed, zero telemetry, and zero network requests.
- **Contributing:** See [CONTRIBUTING.md](./CONTRIBUTING.md) for local development (`agy plugin link .`) and validation instructions.
- **Disclaimer:** This plugin was originally built for personal use and workflow hygiene. You are completely free to download, use, modify, and share it for your own personal or commercial projects under the terms of the [MIT License](./LICENSE). It is provided as-is, without warranty of any kind—please review changes in your repository as part of your normal development workflow.
- **License:** [MIT](./LICENSE) © 2026 John Lloyd Canoy
