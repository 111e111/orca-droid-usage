# Multi-Agent Workflow (Orca)

How larger `orca-droid-usage` tasks run with several agents. Repository files (`AGENTS.md`, `orca-plugin.json`, `README.md`, and `docs/`) are the source of truth; chats and Orca mail are transport only. For Orca CLI commands, see `orca skills get orchestration` and `orca skills get orca-cli`.

## Roles

| Role | Who | Does | Does not |
| --- | --- | --- | --- |
| Owner | The repository maintainer | Picks work, answers decisions, approves gates and releases, runs live Droid/Orca UI checks | Relay context between agents |
| Coordinator | One chat in the main worktree (or a personal Coordinator Bot) | Discovery, specs, starting and steering workers, verifying claims, integrating | Write parallelizable feature code directly |
| Worker | One agent per task, in its own child worktree | Executes one spec, runs `orca plugin validate . && orca plugin test .`, commits on its branch, reports once; stops and asks if placed in the wrong repository | Push, merge, tag, touch `main`, or edit files outside its spec |
| Reviewer | A different model from the worker | Reviews the diff read-only against the acceptance criteria and repository hard rules | Edit the branch |

## When to use a Run (Single-Agent First)

- **Default to a single session:** solve small, sequential, or single-part changes directly with the current agent (followed by an independent read-only cross-model review when needed). Do not start a multi-agent Run for single-part work.
- **Use a subagent:** for a bounded side task inside a session (focused research, targeted inspection) that needs no worktree or gate.
- **Use an Orca Run:** only when there are at least two independent parts (separate files, no dependency on each other's results) and `orca plugin validate . && orca plugin test .` covers them.
- **Parallelism limit:** at most 2–3 workers at once; split strictly by files touched so two workers never edit the same file. The coordinator owns shared docs (`AGENTS.md`, `README.md`, release notes) unless delegated to a single worker.

## Model & effort selection

Match reasoning effort to decision entropy rather than defaulting every worker to maximum effort:

- **Coordinator** (discovery, decomposition, writing specs, verifying claims, merge arbitration): **High** (Medium is fine for pure status relays).
- **Worker — routine** (docs, focused unit tests, localized edits): **Medium** (or lighter).
- **Worker — complex** (PTY/terminal parsing, worker lifecycle, concurrency/timeout bugs, cross-module refactors): **High**.
- **Reviewer** (independent cross-model review): **High**, on a **different model** from the worker.

## Where Run files live

- Templates: `docs/runs/task-spec.md`, `docs/runs/review-spec.md`.
- Each Run's filled specs: `docs/runs/<YYYY-MM-DD>-<slug>/`, written by the coordinator and deleted after the Run closes (keep the public plugin repository lean).

## Lifecycle

1. Discover read-only, then bring open design/scope questions to the owner as multiple choice with a recommendation.
2. Create the Run and one self-contained spec per independent part (`docs/runs/task-spec.md`). Create or start each review task (`docs/runs/review-spec.md`) only after its worker reports a reviewable branch.
3. Start workers in child worktrees of `orca-droid-usage`; if the coordinator's workspace is in another project, name the target repository and machine explicitly. Label each worktree and tell the owner what to watch.
4. Wait for reports; never poll. Answer spec questions; forward real decisions to the owner.
5. Read each report (a succeeded report may still list problems), verify claims yourself (re-run `orca plugin validate . && orca plugin test .` on the integrated branch; confirm scope and hard rules), then run a cross-model read-only review. Fixes go back to the original worker, then the reviewer confirms.
6. Gate in chat: outcome-first summary with clear options (`merge` / `revise` / `drop`); record the answer on the Orca gate.
7. Merge in the agreed order; push or tag (`vX.Y.Z`) only when explicitly approved by the owner; clean up; hold a short retro.

## Gate policy

- **Always requires owner approval:** pushing to remote, merging to `main`, creating/pushing `vX.Y.Z` tags (which automatically update the Orca Community catalog), publishing GitHub Releases, changing `orca-plugin.json` permissions/capabilities, or changing `AGENTS.md` hard rules. (Exception: when the owner explicitly triggers interactive end-of-session archiving, archived doc changes may be committed and pushed directly after a clean privacy/secret check—never for tags, releases, or unapproved hard-rule changes.)

## Worktree environment

Run checks from the repository root in every worktree:

```sh
orca plugin validate . && orca plugin test .
```

- Do **not** add symlinks anywhere in the repository (`orca plugin validate .` rejects symlinks).
- Live Factory Droid CLI (`/limits`) and Orca status bar UI verification require the owner's local signed-in environment; mark those checks as needs-human rather than faking results.

## Cleanup

After merge: release settled workers, remove their child worktrees, and keep local branches if helpful for history (ask the owner first if they want to inspect worker chats).

## Do not

- Add any Orca Community install-count fetching, display, storage, or notification code, or change `"capabilities": []` in `orca-plugin.json`.
- Add symlinks, secrets, personal data, or private local paths to this public repository.
- Paste handoffs between chats; keep task specs and decisions in repository files.
