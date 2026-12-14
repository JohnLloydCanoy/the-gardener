# Contributing to The Gardener

Keep changes focused, minimal, and compatible with both **Antigravity** and **Claude Code**.

## Prerequisites

- **Git**
- **Node.js**
- **Antigravity CLI** (`agy`)
- **Claude Code CLI** (`claude`, optional for local Claude testing)

## Local Development & Verification

Clone into a folder named `the-gardener` so `agy plugin link .` matches the canonical plugin slug:

```bash
git clone https://github.com/JohnLloydCanoy/the-gardener.git
cd the-gardener
agy plugin validate --strict .
agy plugin link .
```

Verify the `SessionStart` hook outputs for both platforms:

```bash
node hooks/session-start.mjs --target antigravity
node hooks/session-start.mjs --target claude
```

To test locally in Claude Code:

```bash
claude --plugin-dir .
```

> Use `agy plugin link .` rather than `agy plugin install .` for local development so Antigravity symlinks your working tree instead of copying `.git/`.

## Repository Conventions

- **Single source of truth for skills:** Keep skills under `skills/<name>/SKILL.md` with YAML `name` and `description` frontmatter.
- **Cross-platform hooks:** Keep Antigravity's hook config at root [`hooks.json`](./hooks.json) and Claude Code's at [`hooks/claude-hooks.json`](./hooks/claude-hooks.json) (linked from `.claude-plugin/plugin.json`). Never add `hooks/hooks.json`, root `AGENTS.md`, or root `GEMINI.md`—they trigger `agy plugin validate --strict .` warnings.
- **Regenerating sprite assets:** After editing `assets/gardener/*-sprite.mjs` or bumping `version` in `plugin.json`, run `node assets/gardener/build-sprites.mjs` to update `assets/gardener/banner.svg` and `assets/logo.svg`.
