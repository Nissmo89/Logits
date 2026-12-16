# Logits contribution rules

## Change review

- A change is ready when the implementation is modular, the relevant test layers pass, and any unsupported test layer is called out with a reason.
- Keep behavior and test names specific enough that a failed test points to the affected subsystem.
- Update the relevant project documentation when build prerequisites, development commands, problem-authoring rules, or runtime behavior change.
- Every change must be committed separately. Keep each commit focused on one coherent application change; do not bundle unrelated work.
- Preserve existing user work in a dirty worktree. Stage only the files belonging to the current change.

## Commit documentation

Every commit must give future contributors enough context to understand the application impact. The commit message and body should include:

- A concise summary of what changed.
- The problem or user need that motivated the change.
- The affected application area and any important behavior changes.
- A short Q&A when the change involves a design or implementation choice:
  - Why was this approach chosen?
  - What alternatives or limitations matter?
- A step-by-step walkthrough of the implementation.
- The validation performed, including unsupported or skipped test layers and the reason.

Use comments in code only where they explain non-obvious behavior, constraints, or application impact. Keep comments concise and useful; do not narrate obvious code or duplicate the commit message.

## Before committing

1. Inspect the working tree and avoid staging unrelated changes.
2. Run the relevant formatter, static checks, and test layers.
3. Review the staged diff and verify that documentation matches the new behavior.
4. Commit the focused change with the required context above.
