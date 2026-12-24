# The AmbyKit workflow

Thirteen phases, each a slash command in your assistant, each producing or updating one artifact. The
happy path is **specify → design → plan → tasks → implement**, where design runs when the feature has a user interface,
with `constitution` once up front and `clarify`/`revise`/`analyze`/`converge`/`review`/`decide`/`run` when you need them.

| Phase | Command | Reads | Writes |
|---|---|---|---|
| Governance (once) | `/amby.constitution` | — | `.amby/constitution.md` |
| Specify (WHAT/WHY) | `/amby.specify` | constitution | `specs/NNN/spec.md` |
| Clarify | `/amby.clarify` | spec | spec (resolves markers) |
| Revise | `/amby.revise` | spec, ui | spec / ui (continues in place) |
| Design (UI) | `/amby.design` | spec | `ui.md`, `design-tokens.json` |
| Plan (HOW) | `/amby.plan` | spec, ui | `plan.md` (+ `data-model.md`, `contracts/`) |
| Tasks | `/amby.tasks` | plan | `tasks.md` + `tests.md` (test design) |
| Analyze | `/amby.analyze` | all | consistency report |
| Implement | `/amby.implement` | tasks (one slice) | code + task/status updates |
| Converge | `/amby.converge` | spec, plan, tasks + code | `tasks.md` (appends gap tasks), story status |
| Review | `/amby.review` | any artifact + a role | findings (advisory); the artifact only with `--apply` |
| Decide | `/amby.decide` | decision index | `.amby/decisions/ADR-###.md` + the index |
| Run | `/amby.run` | spec, plan, tasks, `tests.md` | `tasks.md` check-offs + `.amby/fleet/<run>/` |

## 1. Constitution

Durable, project-wide principles that constrain every feature. Written once, revised rarely. See
[the constitution](./concepts/constitution.md).

## 2. Specify — the WHAT and WHY

Describe the feature in business terms. The spec contains **no technology choices**. It defines user
stories with priorities, EARS functional requirements, Given/When/Then acceptance criteria, and
measurable success criteria. Unknowns become `[NEEDS CLARIFICATION: …]` markers rather than
guesses. In the template, put the one-line title below `title: |-` and keep the indentation so punctuation
such as a colon or `#` stays in the title. See [the spec artifact](./artifacts/spec.md).

## 3. Clarify

Walks the open `[NEEDS CLARIFICATION]` markers, asks you targeted questions, and edits **only** those
lines — cheap and non-destructive.

## 4. Revise

Continues an existing feature: adds new user stories, requirements, and success criteria and refines
existing ones **in place**, preserving every stable ID. Distinct from `specify` (new feature) and
`clarify` (markers only). If the spec is already `done` it makes no edits and points you to
`/amby.specify`; otherwise it sets the spec `in-progress` and leaves completed stories untouched. Can
also extend an existing `ui.md`.

## 5. Design — UI as a first-class artifact

Produces `ui.md` (layout/wireframe, component inventory with props and states, interaction criteria)
and `design-tokens.json` (primitive → semantic → component tokens). A **sign-off gate** makes the
approved UI binding for `plan`/`tasks`/`implement`. See [UI design](./artifacts/ui-design.md). Design runs when the feature
has a user interface; for a feature without one, go from specify straight to plan.

## 6. Plan — the HOW

The first place technology appears. Chooses the stack and architecture consistent with the
constitution, and generates supporting artifacts (`data-model.md`, `contracts/`, `research.md`) as
needed. See [the plan artifact](./artifacts/plan.md).

## 7. Tasks

Turns the plan into an ordered, dependency-aware checklist: stable `T###` IDs, `[P]` parallel
markers, `[US#]` story tags, and each phase's file ownership and Verify check in one `yaml` block, grouped
so foundational work precedes feature work. New features are written in the v2 format
([migrating existing ones](./migration.md)). See
[the tasks artifact](./artifacts/tasks.md). The same phase also writes `tests.md`, the test design: one case per
acceptance criterion with an automate-or-manual decision, decided before any code. See
[the tests artifact](./artifacts/tests.md).

## 8. Analyze

Cross-checks spec ↔ plan ↔ tasks for coverage gaps and inconsistencies, and validates the story
**dependency graph** (cycles, dangling references, orphan stories, what's currently unblocked).

## 9. Implement

Executes tasks one slice at a time, checking off `tasks.md` checkboxes and updating each story's
status as it goes (with `ambykit edit status`, so nobody hand-edits the YAML) — which is what
`ambykit dashboard` reports on.

A task that cannot proceed gets a trailing `⚠ BLOCKED: <reason>` marker (and `↪ DEVIATION: <note>` when it
was done differently than planned); the implementer moves on to another unblocked task. Each phase ends
with one Verify check (a `verify:` entry in the phase block, or a `**Verify:**` line in a 1.x file) that is run
before the checkpoint, and its result (`passed`, `failed` with a reason, `unverified`) is recorded with
`ambykit edit verify`. A failed Verify keeps the checkpoint closed. Run a command from the task file only
when a trusted policy allows it or you explicitly approve it. A person confirms manual checks.
`ambykit dashboard` and `ambykit analyze` surface both at zero model tokens. Syntax:
[tasks artifact](./artifacts/tasks.md).

## 10. Converge

Closes the loop after implementation: checks the code against every `FR-###`/`SC-###`, plan
decision, and checked task; appends one unchecked task per gap under `## Convergence` in `tasks.md`
(`[VERIFY]` for inconclusive items); marks fully covered stories `done`. Append-only and idempotent —
it never edits source. It starts from `ambykit trace <feature> --json` (which requirements have tests),
so it spends effort only on what the matrix cannot answer. Loop `implement → converge` until it reports **converged**.

## 11. Review

Asks a *different* role to critique an artifact — QA on a spec or task list, the Architect on a
plan, the PM on a UI design, or any role via `--as <id>`. Findings are one per line, each tied to a
stable ID with severity and a suggested fix; nothing is modified. `--apply` patches the artifact in
place (IDs are never renumbered) and appends a `## Reviews` record. Advisory, like `analyze`.

## 12. Decide

Records a durable decision as `.amby/decisions/ADR-###.md` (context, decision, alternatives, consequences)
and patches the index. Callable from any phase; it has no role. It points to an existing record instead of
duplicating one, keeps a decision that conflicts with a constitution principle `proposed` for a person to
settle, and `--supersede ADR-###` marks the old record superseded on both sides. Cite records elsewhere as
`ADR-###`; `ambykit analyze` flags a citation with no record. See `docs/artifacts/decision-record.md`.

## 13. Run

`/amby.run <feature>` works a feature through its tasks as a team. The assistant you call it from is the
**lead**. It supplies each worker with a run ID, lane, task IDs, file ownership and artifact references.
Workers claim files with `--worker=<lane>` and keep `--run=<run>` on subsequent fleet commands.
The lead runs the authorized Verify check and records the result. Read-only QA reviews the evidence
against the acceptance criteria and `tests.md` cases before architect review.
A failing Verify keeps the checkpoint closed. A failed review returns only
finding IDs to the same worker, and at the round limit (default 3) the lead stops and asks you. State lives in
`.amby/fleet/<feature>.<n>/`, so a run resumes in a new session; pause, resume and stop are directives that
workers obey at their next report. Defaults (`stallMinutes`, `restartLimit`, `concurrency`, `roundLimit`,
`workerModel`) are the `fleet` object in `.amby/config.json`. Without verified subagent support the lead does
every step itself, in sequence. `ambykit fleet` is the helper the prompt calls; see `docs/cli-reference.md`.

## Roles

Every phase acts as a role defined in `.amby/roles/<id>.md` (PM, UX Designer, Architect, Tech
Lead, Developer, QA by default — project-owned and editable, ≤ 150 words each). Phases load only
their role, by path; pass `--as <id>` to any phase for a one-run alternative perspective. `sync`
warns on oversized roles and refuses duplicate ids; `check` reports removed defaults.

## Parallel features (worktrees)

Every feature has its own branch; `ambykit worktree <feature>` gives it its own **working copy** at
`.worktrees/<feature>/` so two features — or two assistants — can progress side by side with no
checkout switching. Inside a worktree, every phase resolves "the current feature" from the directory
name. Opt in at `ambykit init` (or `"worktrees": true` in `.amby/config.json`) and `/amby.specify`
creates the worktree for each new feature; `ambykit worktree list|remove` and `ambykit check` keep
them tidy.

## Parallel lanes

Worktrees isolate *features*; **lanes** isolate *tasks within one feature*. Every task line ends with
the files it owns, as its last parenthesized group:

```text
- [ ] [T031] [P] [US2] Conflict tests (test/core/lane-conflicts.test.ts, test/helpers/)
```

Paths are repo-relative and comma-separated, directories end in `/`, and globs are not allowed. Two
open tasks in the same phase **conflict** when their paths overlap (a directory overlaps every file
beneath it) and at least one is marked `[P]`; `ambykit analyze` reports them and exits non-zero, so
CI can gate on it. Fix a conflict by dropping `[P]` or moving one task to a later phase.

When a phase is clean, `ambykit lane <feature>` creates one worktree per lane, each with only its own
tasks in a manifest, and `/amby.implement` run inside a lane works only those task ids. Lane progress
shows in the dashboard's WORKTREES & AGENTS panel and counts toward the feature. When the lanes are
done, `ambykit lane merge <feature>` merges them back, resolving check-off-only `tasks.md`
differences automatically.

## Supported assistants

The same neutral prompts are emitted for eighteen targets: Claude Code (CLI + VS Code), GitHub Copilot
(VS Code + CLI), OpenCode, Cursor (+ CLI), Antigravity (IDE + CLI), Codex CLI, Gemini CLI, LLxprt
Code, Qwen Code, Kilo Code, Augment Code, Windsurf, Kiro and Pi. Each gets its native command format
(Markdown, TOML, workflows or skills; Antigravity uses skills, since its workflows were retired on
2026-10-19, and its CLI lists them as `/amby-specify` and so on); see [tool compatibility](./tool-compatibility.md). Editing a
prompt once and running `ambykit sync` updates all of them.

## Dependencies & prioritization

Stories and features carry `priority` (P1/P2/P3) and `depends-on`/`blocked-by` references by stable
ID, in the spec's frontmatter `stories:` list (and a feature may declare `depends-on` on other features).
`tasks` orders work topologically within the foundational-first gate; `analyze` validates the
graph; `dashboard` shows blocked vs. buildable. See [the spec artifact](./artifacts/spec.md) for the
metadata shape.
