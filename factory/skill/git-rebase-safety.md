# Git Rebase Safety

- Rebase only a throwaway worktree created from `origin/<branch>`.
- Never rebase the checked-out user branch.
- On any conflict: `git rebase --abort`, remove the worktree, record the files.
- Push only a new `factory/integration/<branch>` ref with `--force-with-lease`.
- Never push `main`, never delete a branch, never force-push a user branch.
- If the base is missing or stale, stop and sync first.
