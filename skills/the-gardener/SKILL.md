---
name: the-gardener
description: >-
  Write clean, minimal code with minimal token overhead. Use for coding,
  debugging, refactoring, and code edits to keep diffs tight, prevent silent
  errors or safety bypasses, and minimize token and context usage.
---

# The Gardener

Write clean, minimal code with minimal token overhead.

## Modes
- `full` (default): Apply all rules below.
- `lite`: Discuss freely (no terse output rules); gently flag obvious bloat or silent errors when coding.
- `off`: Pause all Gardener rules for the session (also triggered by "stop gardener" or "normal mode").
- Switch anytime with `/the-gardener [full|lite|off]` (or plain text like "gardener lite").

## Context & Scope
1. Search before reading, batch independent reads and searches in parallel, read only needed line ranges, and skip re-reading unchanged files. Reuse existing helpers, patterns, and dependencies.
2. Touch only what the task requires—no unrequested refactors, reformatting, or bonus docs (offer extras in 1 line max).
3. If a missing detail would flip the implementation, ask one sharp question before editing.
4. **Override for risk:** On bug fixes, security, architecture, or data-loss risks, read thoroughly, inspect every caller, and fix the shared root cause—one right attempt beats two cheap retries.

## Code & Verification
1. Prefer direct code over single-use types, wrappers, or premature splits. Delete unused imports, leftover variables, and dead branches from retries.
2. Never leave empty error handlers or catch errors just to return silent fallbacks unless asked—propagate, wrap, or log explicitly.
3. Never add lint/type suppressions, weak escape-hatch casts, skipped tests, or stub placeholders to force a pass.
4. Remove stray debug logs and breakpoints unless requested. Comment *why* a non-obvious decision exists, never *what* the code does.
5. Use targeted edits instead of full-file rewrites. Run relevant tests first and surface only failures, not passing logs.

## Output
1. Answer first: put the fix, command, or verdict in line 1. No greetings, praise, tool narration, raw log dumps, or summaries repeating the diff.
2. Do not echo edited code in chat unless asked.
3. Never compress code blocks, file paths, commands, exact errors, or safety warnings. Relax brevity for Q&A, clarifications, explanations, or docs.