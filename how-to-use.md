# How to Use Gardener

Gardener is designed to be **zero-effort**: install it once, and it protects every `agy` coding session automatically.

---

## 1. Installation

Install Gardener globally so it is active across all your projects:

```bash
agy plugin install <path-or-repo-url>
```

*(Alternatively, place the `gardener/` plugin folder inside `~/.gemini/config/plugins/` for global use, or `.agents/plugins/` inside a single repository to share it with your team.)*

Once installed, **you don't need to activate anything**—Gardener is enabled by default in every `agy` session.

---

## 2. Automatic Mode (Every Session)

During normal coding, Gardener works silently in the background:

1. **You give `agy` a task** (e.g., *"Add a `fetchUserEmail(id)` helper in `src/users.ts`"*).
2. **While coding**, Gardener's rules steer the agent away from single-use wrappers, bloated diffs, and silent `catch` blocks.
3. **Before finishing**, Gardener's `Stop` hook inspects your `git diff`:
   - If the diff is clean, the agent finishes normally.
   - If Gardener spots dead helpers, swallowed errors, or unnecessary abstractions, it flags them so the agent prunes its own weeds before handing the code back to you.

---

## 3. Optional Manual Commands

Whenever you want an explicit check or cleanup—even on code you wrote yourself—use Gardener's skills:

| Command | What It Does | When to Use |
| :--- | :--- | :--- |
| **`/gardener-review`** | Scans your current `git diff` and lists bloated diffs, dead code, silent errors, and over-engineering (**read-only**). | Right before committing or opening a PR. |
| **`/gardener-prune`** | Runs the review and **automatically cleans up** the flagged issues in your current diff. | After a messy coding session when you want a quick trim. |
| **`/gardener-audit`** | Audits an existing file or folder (e.g., `/gardener-audit src/api`) beyond just the current diff. | When cleaning up legacy code or an inherited module. |

### Example

```text
> /gardener-review

🌱 Gardener Review (current diff):
  - src/auth.ts:14  [Dead Code] Unused helper `parseTokenLegacy`
  - src/auth.ts:42  [Silent Error] `catch (e) {}` swallows JWT errors
  - src/types.ts:3  [Over-engineered] `ITokenConfig` interface only used once

Run `/gardener-prune` to clean these up, or tell me which ones to fix.
```

---

## 4. Turning Gardener Off (Optional)

If you want to pause Gardener temporarily (for example, during a quick throwaway prototype), disable it in `~/.gemini/config/config.json`:

```json
{
  "plugins": {
    "gardener": {
      "enabled": false
    }
  }
}
```

Set `"enabled": true` (or remove the entry) to turn it back on.

---

## 5. Architecture, Tech Stack & File Structure (Planned)

### Recommended Stack
- **Language:** TypeScript (Node.js), bundled into a single fast CLI (`dist/gardener.mjs`) for ~50–100ms startup across Windows, macOS, and Linux.
- **Plugin Layer:** Antigravity native plugin (`plugin.json`, `hooks.json`, `rules/AGENTS.md`, `skills/*/SKILL.md`).
- **Diff & Git Parsing:** `git diff` + `parse-diff` to inspect only changed lines rather than scanning the whole repository.
- **Polyglot AST Parsing:** `web-tree-sitter` (WASM) to accurately detect dead code, silent errors, and over-engineering across languages.
- **Config & Testing:** `.gardener.json` (`zod`) and `vitest`.

### Full File Structure

```text
gardener/
├── plugin.json                     # Antigravity plugin manifest
├── hooks.json                      # Lifecycle hooks (Stop hook -> runs dist/gardener.mjs)
├── package.json                    # Node/TS dependencies & build scripts
├── tsconfig.json
├── README.md
├── how-to-use.md
│
├── rules/
│   └── AGENTS.md                   # Always-on coding & minimalism rules
│
├── skills/                         # Manual /commands
│   ├── gardener-review/SKILL.md    # /gardener-review (read-only diff report)
│   ├── gardener-prune/SKILL.md     # /gardener-prune (auto-cleanup diff)
│   └── gardener-audit/SKILL.md     # /gardener-audit (folder/repo-wide audit)
│
├── src/                            # Local analyzer engine (TypeScript)
│   ├── cli.ts                      # Entry point (hook stdin JSON + CLI flags)
│   ├── config.ts                   # Loads .gardener.json defaults & overrides
│   ├── git/diff.ts                 # Extracts changed files & modified lines
│   ├── parser/
│   │   ├── tree-sitter.ts          # Loads WASM grammars per file extension
│   │   └── symbols.ts              # Extracts functions, interfaces, imports, catch blocks
│   ├── rules/
│   │   ├── dead-code.ts            # Unused helpers/imports/exports added in diff
│   │   ├── silent-errors.ts        # Empty catch/except, swallowed errors, fallback masks
│   │   ├── over-engineering.ts     # Single-use interfaces, wrappers, premature factories
│   │   └── diff-bloat.ts           # Unrelated edits, comment churn, oversized functions
│   └── report/
│       ├── formatter.ts            # Formats concise Weed Report
│       └── hook-response.ts        # Outputs Antigravity Stop hook JSON decision
│
├── dist/gardener.mjs               # Bundled single-file CLI
└── tests/                          # Fixture diffs & rule unit tests
```

