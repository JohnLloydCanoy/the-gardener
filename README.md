#  THE GARDENER

**The Gardener** Just like a gardener tending your backyard, The Gardener checks your git diff before AI finishes—catching silent errors, safety bypasses, and debug bloat.

---

## How It Works

Once installed, Gardener is **always active** in every `agy` coding session:

1. **Always-On Rules (`rules/AGENTS.md`):** Guides the agent *while* it writes code to keep changes minimal, reuse existing code, and handle errors explicitly.
2. **Automatic `Stop` Hook (`hooks.json`):** Runs a fast local check on `git diff` right before the agent finishes a task, surfacing any weeds so the agent can prune them before handing the code back to you.
3. **On-Demand Skills (`skills/`):** Optional manual commands (`/gardener-review`, `/gardener-prune`, `/gardener-audit`) available whenever you want a targeted review or deep clean.

---
