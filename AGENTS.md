# Repository Rules

## Hard Rule: Public Release Scope (No Install Count)

- **Never add Orca Community install-count fetching, display, storage, or notification features to this repository.**
- Public releases published from this repository (`111e111.droid-usage`) must remain strictly focused on reading and displaying Factory Droid quota usage, with `"capabilities": []` in `orca-plugin.json`.
- Install-count tracking/display belongs **only** in the maintainer's separate private local-only plugin copy and must never be ported, merged, or pushed into this public repository.

## Release Notes

- Do **not** add symlinks to this repository (Orca's community plugin validator rejects symlinks).
- Before tagging a new release (`vX.Y.Z`), verify with `orca plugin validate .` and `orca plugin test .`.
- Pushing a `vX.Y.Z` tag automatically updates the Orca Community catalog; optionally create a matching GitHub Release for release notes and watcher notifications.

## Multi-Agent Workflow

- Follow `docs/workflow.md` (Single-Agent First, Orca Run roles, model & effort selection, optional quality steps, cross-model read-only review, and owner gates) and the spec templates in `docs/runs/`.
- **Pre-write worktree isolation (keep `main` clean):** before the first write in `main`, run `git status --short` and `git worktree list`. If another worktree has unmerged or uncommitted work (or a running agent), `main` is dirty, or the edit is non-trivial (more than two files or beyond a small doc/archive edit), do not edit `main` directly: create a child worktree (`orca worktree create --name <slug> --base-branch main --json`) and edit/commit in that new path from the same session (no `/orchestration` Run needed; ask the owner if the task depends on `main`'s uncommitted changes). Exceptions: tiny, clean, single-session doc/archive edits (1–2 files), and the single coordinator's Run bookkeeping and approved merges when `main` has no foreign uncommitted edits.
- **Independent review default** (when the writer is not on a Gemini model): Antigravity on `gemini-4-neon-high` — preferred as a read-only Orca worker (`orca orchestration worker-start --environment local --agent antigravity --model gemini-4-neon-high --worktree current --spec-file <review-spec>`), or headless `agy -p "<review prompt>" --model gemini-4-neon-high --settings scripts/agy-review-settings.json` (never `--mode plan` or `--dangerously-skip-permissions`). Confirm afterwards that the working tree and `HEAD` are unchanged. When the writer is on a Gemini model or Antigravity is unavailable, use a non-Gemini reviewer (Droid reviewer subagent or Orca `--agent droid` / `--agent claude`).

## Session Archiving & Memory

- Default discussion conclusions in session notes or handovers to `tentative` (not settled rules); only promote to `confirmed` after explicit owner approval or verification.
- When the owner explicitly asks to archive a session, run the pre-commit privacy/secret check (and `orca plugin validate . && orca plugin test .` if code/config changed), then commit and push the archived changes directly (interactive archive only; never for unattended automations, `vX.Y.Z` tags/releases, or unapproved hard-rule changes).
