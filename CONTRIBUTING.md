# Contributing to The Gardener

Thank you for contributing to **The Gardener**! Please follow the guidelines below so the repository stays compatible with Antigravity's plugin loader and CI checks.

## Prerequisites

- **Node.js** `>= 20.0.0`
- **Git** `>= 2.20`
- **Antigravity CLI** (`agy`)

## Local Development Setup

Clone the repository into a folder named `the-gardener` (so `agy plugin link .` matches the canonical plugin directory name):

```bash
git clone https://github.com/JohnLloydCanoy/the-gardener.git
cd the-gardener
npm install
npm run build
agy plugin validate --strict .
agy plugin link .
```

> Use `agy plugin link .` rather than `agy plugin install .` for local development so Antigravity symlinks your working tree instead of copying `node_modules/` and `.git/`.

## Scripts & Verification

Run these checks before opening a pull request:

```bash
npm run typecheck
npm test
npm run build
npm run check-version
agy plugin validate --strict .
```

## Important Repository Conventions

- **Keep contributor docs in `CONTRIBUTING.md` (never root `AGENTS.md` or `GEMINI.md`):** Antigravity loads plugin rules strictly from `rules/` (`rules/AGENTS.md`). Adding a root `AGENTS.md` or `GEMINI.md` triggers an `agy plugin validate --strict .` warning.
- **Rebuild `dist/gardener.mjs` whenever `src/` changes:** `agy plugin install` clones this repository directly without running `npm install` or a build step. Because `dist/gardener.mjs` is committed as a zero-dependency runtime bundle, always run `npm run build` and commit the updated `dist/gardener.mjs` after editing `src/`.
- **Keep versions in sync:** `package.json` and `plugin.json` must share the exact same SemVer `version` (checked by `npm run check-version`).
