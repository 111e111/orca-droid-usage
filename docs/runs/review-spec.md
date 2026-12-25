# Review <id>: <title of the task under review>

<!-- L2 template; keep a copy at docs/runs/review-spec.md. Create or start this review only after the worker reports a reviewable branch, and fill <branch> from that report. The reviewer must be a different model from the worker. Read-only. For a merge-gate council, start two or more reviews from this spec on different models; reviewers do not read each other's reports. -->
<!-- project-bootstrap: templates/L2/review-spec.md@c25495a -->

## Goal

Review the change from task `<task id>` against its acceptance criteria and `AGENTS.md` hard rules. Do not edit the branch.

## What to review

- Repository: `orca-droid-usage`
- Branch: `<branch reported by the worker>` against `<base>`
- Diff: `git diff <base>...<branch>`
- Spec and acceptance criteria: `docs/runs/<YYYY-MM-DD>-<slug>/<task-spec>.md`

## Check

1. **Acceptance criteria:** every deliverable met, partly met, or not met, with evidence.
2. **Correctness:** parsing logic, edge cases, timeouts, error paths, PTY/worker lifecycle, concurrency and races.
3. **Hard rules & public safety:** no install-count features, `"capabilities": []` preserved, no symlinks, no secrets, personal data, or private local paths.
4. **Tests:** run `orca plugin validate . && orca plugin test .` if possible; confirm tests exercise the acceptance criteria and edge cases, not only the happy path.
5. **Scope:** only the files listed in the spec changed; no unrelated edits.
6. **Integration:** conflicts with parallel branches or release/versioning follow-ups needed.

## Output

- **Verdict:** `approve` | `approve with nits` | `request changes`
- **Findings:** one per line: `<file>:<line>` · `blocking` or `nit` · what is wrong · evidence or reproduction · suggested fix
- **Checks run:** commands and results; say which you could not run and why
- **Open questions** for the coordinator or owner
