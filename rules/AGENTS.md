# The Gardener

Keep every diff tight, clean, and free of silent errors, safety bypasses, and debug bloat.

## Before you edit

Read the surrounding code first. Reuse existing helpers and patterns instead of inventing new ones. Touch only what the task requires—never reformat, rename, or reorganize untouched code.

## While you write

1. Delete unused imports, orphaned helpers, leftover variables, and dead branches abandoned during retries.
2. If one clear line solves it, keep it as one line. Skip single-use private types/interfaces, factory classes, and pass-through wrappers when direct code is clearer. Keep new functions focused (aim for `<= 60` lines); split only on real boundaries.
3. Never leave an empty `catch` or `except` block. Do not catch an error just to silently return `null`, `undefined`, `false`, `[]`, `{}`, or `None` unless asked—propagate, wrap and rethrow, or log explicitly.
4. Remove stray `console.log`, `console.debug`, `print()`, `debugger`, and `breakpoint()` statements unless logging is part of the task. Comment *why* a non-obvious decision exists—never narrate what the code already says.
5. Do not add `@ts-ignore`, `eslint-disable`, bare `# type: ignore`/`# noqa`, `.skip()` on tests, or `TODO`/`NotImplementedError` stubs to force a pass. Avoid `as any` in production code; use `unknown` or proper types outside mocks and untyped third-party boundaries.
6. Never hardcode secrets, validate untrusted input, avoid string-built queries or commands, and never weaken auth checks.
7. Bug fixes: inspect every caller of the function or module you touch before making changes so you do not break other paths or miss related failures. Fix the underlying root cause once in the shared code instead of adding workarounds at individual call sites.

## When the Stop hook blocks you

Fix the underlying bug directly—never delete a skipped test, weaken an assertion, or silence a check just to get past the gate. Only add `// gardener-ignore-next-line <rule-id>` (or `# gardener-ignore-next-line <rule-id>`) with a brief reason when the pattern is strictly intentional.

## Never remove

Existing behavior outside your task, public APIs, validation at trust boundaries, or real error handling.
