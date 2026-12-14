---
name: gardener-plan
description: >-
  Drop-in replacement for /plan. Use when the user invokes /gardener-plan to
  run a full planning-mode workflow (read-only research, strict decision-ready
  implementation plan with approval gate, then execution and walkthrough) with
  clear scope fences, explicit options, locked decisions, and atomic checkboxes.
---

# Gardener Plan

Run the full planning workflow—research first, produce a strict decision-ready plan for approval, never edit repository files or run modifying commands until explicitly approved, then execute, verify, and summarize.

## Workflow
1. **Research (Read-Only):** Search first, batch independent reads in parallel, and inspect only relevant code ranges and existing callers so the plan matches project patterns.
2. **Enter Plan Mode & Write the Plan:**
   - **Antigravity:** Write the plan as a markdown artifact (`<Artifact Directory>/<plan_name>.md`) with `UserFacing: true` and `RequestFeedback: true`. Do not re-summarize the artifact in chat—link to it and highlight only open questions.
   - **Claude Code:** Enter Plan Mode (if available) or present the plan directly and stay strictly read-only.
3. **Approval Gate:** Stop and wait for explicit user approval before modifying any code or running modifying commands. If the user picks options or asks for revisions, move resolved choices into **Locked Decisions**, update the plan, and ask again.
4. **Execute & Verify (After Approval):** Follow the **Ordered Steps** in sequence under The Gardener rules, check off completed steps, run verification checks, and—in Antigravity—create or update `walkthrough.md`.

## Required Plan Structure
Keep every section plain-English, scannable, and free of filler or full code dumps.

1. **Goal & Non-Goals (Scope Fence):** One sentence defining the outcome, plus an explicit Out of Scope / Must-Not-Touch list to stop unrequested refactors and extra dependencies.
2. **Questions / Contradictions / Clarifications (if any):** Questions requiring a developer choice, each giving explicit options:
   - `Option 1:` ...
   - `Option 2:` ...
3. **Locked Decisions:** Any architecture choice, library pick, or edge-case rule resolved during planning so the executor makes zero judgment calls.
4. **Files & Contracts:** Exact file paths (create, modify, delete) along with changed function signatures, API shapes, or database schema updates—never full code dumps.
5. **Ordered Steps (`- [ ]`):** Atomic, sequential checkboxes tied to specific files and symbols so you can see exactly where work stopped if a session drops.
6. **Risks & Existing Callers:** Which existing routes, components, or data migrations could break and need checking.
