# Task <id>: <title>

<!-- L2 template; keep a copy at docs/runs/task-spec.md. The coordinator saves each filled spec under docs/runs/<YYYY-MM-DD>-<slug>/. A worker sees only this spec: make it self-contained. Do not refer to "the discussion above". -->
<!-- project-bootstrap: templates/L2/task-spec.md@c25495a -->

## Goal

<What and why, in two or three sentences.>

## Where you work

- Repository: `orca-droid-usage`
- Base branch: `main` (or `<base>`)
- Worktree and branch: `<worktree / branch>`
- Parallel workers and owned files: `<other workers and which files they own>`
- Model and effort: `<model id>` at `<effort level>` (`routine` or `complex`, per `docs/workflow.md`)

If your worktree is not a checkout of `orca-droid-usage`, stop and ask the coordinator before editing anything; do not create your own checkout.

## Sources (read-only)

- `<path or command>`: `<what to take from it>`
- `<path or command>`: `<what to take from it>`

## Deliverables

Edit only these files:

- `<path>`: `<what it must contain>`
- `<path>`: `<what it must contain>`

## Rules

- **Hard rules (`AGENTS.md`):** never add Orca Community install-count features; keep `"capabilities": []` in `orca-plugin.json`; never add symlinks; never commit secrets, personal data, or private local paths (this is a public MIT repository).
- **Style and language:** English; match existing ESM (`.mjs`) and test style (`quota.test.mjs`).
- **Checks:** run `orca plugin validate . && orca plugin test .` from the repository root.
- **Commits:** small, focused, imperative commit messages (e.g. `Fix ...`, `Add ...`). Do not push, merge, or tag.
- Ask the coordinator when blocked or when a scope/design decision is needed; do not guess.

## Evidence of done

The final report must contain:

- one line per changed file;
- full output of `orca plugin validate . && orca plugin test .`;
- `git log --oneline <base>..HEAD` and `git status --short` (clean);
- whether the model and effort fit the task (`too low`, `right`, `more than needed`);
- anything you were unsure about, could not verify without live Droid/Orca UI, or did not finish.
