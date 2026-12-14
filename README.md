<p align="center">
  <img src="./assets/gardener/banner.svg" alt="THE GARDENER — version 0.2.0 — chibi gardener pruning a bonsai" width="912" />
</p>

<p align="center">
  <a href="./plugin.json"><img src="https://img.shields.io/badge/version-0.2.0-10B981?style=flat-square" alt="Version 0.2.0" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-E8B84B?style=flat-square" alt="License: MIT" /></a>
</p>

# THE GARDENER

Write clean, minimal code with minimal token overhead—for **Antigravity** and **Claude Code**.

---

## How It Works

- **Auto-loaded on turn 1:** A local, zero-dependency Node.js `SessionStart` hook ([`hooks/session-start.mjs`](./hooks/session-start.mjs)) injects [`skills/gardener/SKILL.md`](./skills/gardener/SKILL.md) automatically at session start—keeping diffs tight, reads batched and targeted, error handling explicit, and replies concise.
- **Modes (`/gardener [full|lite|off]`):** Starts in `full` (strict coding + token efficiency, automatically relaxed for Q&A, clarifications, explanations, and docs). Switch anytime to `lite` (discuss freely) or `off` (`stop gardener` / `normal mode`).
- **Structured Planning (`/gardener-plan`):** On-demand drop-in replacement for `/plan` ([`skills/gardener-plan/SKILL.md`](./skills/gardener-plan/SKILL.md)) enforcing scope fences, option-based clarifications, locked decisions, file contracts, atomic `- [ ]` steps, and caller risk checks.

---

## Requirements & Installation

- **Node.js** (used by the local `SessionStart` hook; zero external packages)
- **Antigravity** (`agy` CLI / IDE / App) or **Claude Code**

### Antigravity

```bash
agy plugin install https://github.com/JohnLloydCanoy/the-gardener

# Pause, resume, or uninstall
agy plugin disable the-gardener
agy plugin enable the-gardener
agy plugin uninstall the-gardener
```

*(For team-wide repo setups, place or submodule this directory at `.agents/plugins/the-gardener/` or register it in `.agents/plugins.json`.)*

### Claude Code

```bash
# Install from GitHub marketplace
/plugin marketplace add JohnLloydCanoy/the-gardener
/plugin install the-gardener

# Or load locally for development
claude --plugin-dir .
```

---

## Releases, Privacy & License

- **Changelog:** [v0.2.0](./docs/2026/v0.2.0.md) · [v0.1.0](./docs/2026/v0.1.0.md)
- **100% Local:** Zero external dependencies, zero telemetry, and zero network requests.
- **Contributing:** See [CONTRIBUTING.md](./CONTRIBUTING.md) for local setup and strict validation.
- **Disclaimer & License:** Provided as-is under the [MIT License](./LICENSE) © 2026 John Lloyd Canoy—review repository changes as part of your normal development workflow.
