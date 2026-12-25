# Multi-Agent Workflow (Orca)

<!-- project-bootstrap: templates/L2/workflow.md@c25495a -->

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
- **One writer per coupled unit:** extra agents contribute judgement (proposals, independent reviews), not concurrent edits to the same files.

## Model & effort selection

Match reasoning effort to decision entropy rather than defaulting every worker to maximum effort:

- **Coordinator** (discovery, decomposition, writing specs, verifying claims, merge arbitration): **High** (Medium is fine for pure status relays).
- **Worker — routine** (docs, focused unit tests, localized edits): **Medium** (or lighter).
- **Worker — complex** (PTY/terminal parsing, worker lifecycle, concurrency/timeout bugs, cross-module refactors): **High**.
- **Reviewer** (independent cross-model review): **High**, on a **different model** from the worker.
- **Re-check across model generations:** these effort levels are "how" rules; re-check them when the main model moves to a new generation or about every three Runs (stress test in `project-bootstrap`'s `guide/tiers.md`).

## Optional quality steps (proposed)

Use only when the trigger holds; prune at a retro if a step stops changing decisions (see `project-bootstrap`'s `guide/orca-runs.md`):

- **Decision council:** for expensive-to-reverse design or interface choices, ask 2–3 different models independently with the same context; give the owner options with why and why not.
- **Spec check:** for Runs with three or more workers or a cross-repository split, a model other than the coordinator reads the specs read-only before any worker starts (disjoint editable files, checkable criteria, missing constraints).
- **Merge-gate council:** high-risk change classes (`orca-plugin.json`, `worker.mjs` PTY/lifecycle handling, `AGENTS.md` hard rules, or release-affecting changes) get 2 independent read-only reviews on different models from the same review spec, without reviewers reading each other's reports; other changes keep one reviewer.

## Independent review setup

- **Default reviewer** (when the writer is not on a Gemini model): Antigravity on `gemini-4-neon-high`.
  - **Preferred (Orca):** `orca orchestration worker-start --environment local --agent antigravity --model gemini-4-neon-high --worktree current --spec-file <read-only review spec>` (reports back through Orca; spec must state read-only).
  - **Alternative (without Orca, or when permissions must be enforced):** `agy -p "<review prompt>" --model gemini-4-neon-high --settings scripts/agy-review-settings.json`. Never add `--mode plan` or `--dangerously-skip-permissions`.
  - Either way, confirm afterwards that the working tree and `HEAD` are unchanged.
- **Fallback reviewer** (when the writer is on a Gemini model, or Antigravity is unavailable): a reviewer on another model (a Droid reviewer subagent when writing from Droid, otherwise an Orca worker of a non-Gemini agent such as `--agent droid` or `--agent claude`).

## Where Run files live

- Templates: `docs/runs/task-spec.md`, `docs/runs/review-spec.md`.
- Each Run's filled specs: `docs/runs/<YYYY-MM-DD>-<slug>/`, written by the coordinator and deleted after the Run closes (keep the public plugin repository lean).

## Lifecycle

1. Discover read-only, then bring open design/scope questions to the owner as multiple choice with a recommendation (running a decision council first if the choice is expensive to reverse).
2. Create the Run and one self-contained spec per independent part (`docs/runs/task-spec.md`, recording model and effort); run a spec check if the Run has 3+ workers or spans repositories. Create or start each review task (`docs/runs/review-spec.md`) only after its worker reports a reviewable branch.
3. Start workers in child worktrees of `orca-droid-usage`; if the coordinator's workspace is in another project, name the target repository and machine explicitly. Label each worktree and tell the owner what to watch.
4. Wait for reports; never poll. Answer spec questions; forward real decisions to the owner.
5. Read each report (a succeeded report may still list problems), verify claims yourself (re-run `orca plugin validate . && orca plugin test .` on the integrated branch; confirm scope and hard rules), then run a cross-model read-only review (or a merge-gate council of 2 independent models for high-risk classes listed above). Fixes go back to the original worker, then the reviewer confirms.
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

## Keeping `main` clean (pre-write isolation)

- Before the first write in a `main` session, run `git status --short` and `git worktree list`. Treat another listed worktree as active if it has a running agent, unmerged commits, or uncommitted changes.
- If another worktree is active, `main` already has uncommitted changes, or the edit is non-trivial (more than two files, multi-step, or beyond a small doc/archive edit), do not edit `main` directly: create a child worktree (`orca worktree create --name <slug> --base-branch main --json`) and perform edits, checks, and commits in that new path from the same session (plain `orca-cli`, no `/orchestration` Run required). A new worktree omits `main`'s uncommitted changes; ask the owner if the task depends on them.
- Direct edits on `main` are allowed only for (1) tiny, clean, single-session doc or archive edits (1–2 files) when `main` is clean and no other worktree is active, or (2) the single coordinator's Run bookkeeping and approved integration merges when `main` has no foreign uncommitted edits. Merging any worktree branch back to `main` still follows the Gate policy above; remove a single-session child worktree after it merges or is dropped.

## Cleanup

After merge: release settled workers, remove their child worktrees, and keep local branches if helpful for history (ask the owner first if they want to inspect worker chats).

## Do not

- Add any Orca Community install-count fetching, display, storage, or notification code, or change `"capabilities": []` in `orca-plugin.json`.
- Add symlinks, secrets, personal data, or private local paths to this public repository.
- Paste handoffs between chats; keep task specs and decisions in repository files.
