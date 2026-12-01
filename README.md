#  THE GARDENER

**Gardener** is an AI coding agent plugin for **Antigravity (`agy` CLI)** that anchors codebase quality by pruning bloated AI diffs, preventing over-engineered boilerplate, and weeding out dead code and silent errors.

---

## Why Gardener?

AI coding agents optimize for *getting things to work*, which often leaves behind digital weeds:
- **Bloated diffs** (unrelated edits, formatting churn, chatty comments)
- **Over-engineered boilerplate** (single-use interfaces, unnecessary factories/wrappers)
- **Dead code** (orphaned helpers or imports left over from multi-turn retries)
- **Silent errors** (empty `catch`/`except` blocks or fallback defaults that hide real failures)

Gardener keeps your codebase clean automatically—without slowing you down.

---

## How It Works

Once installed, Gardener is **always active** in every `agy` coding session:

1. **Always-On Rules (`rules/AGENTS.md`):** Guides the agent *while* it writes code to keep changes minimal, reuse existing code, and handle errors explicitly.
2. **Automatic `Stop` Hook (`hooks.json`):** Runs a fast local check on `git diff` right before the agent finishes a task, surfacing any weeds so the agent can prune them before handing the code back to you.
3. **On-Demand Skills (`skills/`):** Optional manual commands (`/gardener-review`, `/gardener-prune`, `/gardener-audit`) available whenever you want a targeted review or deep clean.

---

## Plugin Structure

```text
gardener/
├── plugin.json                # Plugin manifest
├── rules/
│   └── AGENTS.md              # Always-on coding & minimalism rules
├── hooks.json                 # Automatic Stop hook for git diff checks
└── skills/
    ├── gardener-review/
    │   └── SKILL.md           # /gardener-review (read-only diff review)
    ├── gardener-prune/
    │   └── SKILL.md           # /gardener-prune (auto-cleanup diff)
    └── gardener-audit/
        └── SKILL.md           # /gardener-audit (audit existing files/folders)
```

---

## Getting Started

See [how-to-use.md](./how-to-use.md) for installation, daily workflow examples, manual commands, and how to toggle Gardener on or off.
