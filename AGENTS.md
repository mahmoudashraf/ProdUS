# ProdUS development

- Use the primary checkout on `main` for all ProdUS work, including the owner
  experience, experts and teams, and the review workers. Do not create or
  switch to a feature branch, release branch, or separate development worktree.
- Check `git branch --show-current`, `git worktree list` and `git status --short`
  before editing. If another checkout is open, locate the shared `main` checkout
  first. Coordinate overlapping edits, migration numbers, builds and commits
  with other active sessions. Never stage another session's work by accident.
- Use the tested commit on `origin/main` for releases. Publishing images is
  separate from deployment. Keep secrets, local reports and test captures out
  of commits.
