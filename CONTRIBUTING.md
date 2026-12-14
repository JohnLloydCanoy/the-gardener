# Contributing to The Gardener

Thank you for contributing to **The Gardener**! Please follow the guidelines below so the repository stays compatible with Antigravity's plugin loader.

## Prerequisites

- **Git**
- **Antigravity CLI** (`agy`)

## Local Development Setup

Clone the repository into a folder named `the-gardener` (so `agy plugin link .` matches the canonical plugin directory name):

```bash
git clone https://github.com/JohnLloydCanoy/the-gardener.git
cd the-gardener
agy plugin validate --strict .
agy plugin link .
```

> Use `agy plugin link .` rather than `agy plugin install .` for local development so Antigravity symlinks your working tree instead of copying `.git/`.

## Verification

Run strict plugin validation before opening a pull request:

```bash
agy plugin validate --strict .
```

## Important Repository Conventions

- **Keep contributor docs in `CONTRIBUTING.md` (never root `AGENTS.md` or `GEMINI.md`):** Antigravity loads plugin rules strictly from `rules/` (`rules/AGENTS.md`). Adding a root `AGENTS.md` or `GEMINI.md` triggers an `agy plugin validate --strict .` warning.
- **Regenerating sprite assets (optional):** If you edit `assets/gardener/*-sprite.mjs` or bump `version` in `plugin.json`, run `node assets/gardener/build-sprites.mjs` to update `assets/gardener/banner.svg` and `assets/logo.svg`.
