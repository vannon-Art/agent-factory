# Git Integration Order

- One wave has at most three branches.
- Recheck every branch against the current base before a wave.
- Clean branches first; conflicts and deletions before any push.
- Level 3 (push + PR) needs a model review.
- Level 4 (merge/force/delete) is never automatic.
- Level 5 (unavoidable data loss) blocks and asks the team.
- The pipeline creates PRs; it never merges to main.
