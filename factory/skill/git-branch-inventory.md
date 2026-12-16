# Git Branch Inventory

Read-only branch evidence for integration planning.

- Use `git fetch --prune origin` before a plan, never during a GET.
- Record base, ahead, behind, changed files, deleted files and last commit.
- A branch that exists only on `origin` is still real material.
- Mark a conflict only when `git merge-tree --write-tree` exits non-zero.
- Never call a branch clean because a diff looks small.
- Every claim needs a branch name or a `path:line` reference.
