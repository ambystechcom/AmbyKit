# Getting started

## Requirements

- Node.js ≥ 22
- One or more supported AI coding assistants ([tool compatibility](./tool-compatibility.md))

## 1. Initialize

From your project root:

```bash
npx @ambystech/ambykit init
```

`init` will:

1. Create `.amby/` (your constitution + config) and a `specs/` directory.
2. Detect installed assistants and let you pick which to target.
3. Emit each selected tool's native command/rules files.
4. Write a shared `AGENTS.md` (and a `CLAUDE.md` bridge for Claude Code).

Re-run any time to add a tool (`ambykit add cursor`) or refresh generated files (`ambykit sync`).

### Already have a project (and a `CLAUDE.md` / `AGENTS.md`)?

`init` is **non-destructive**. If a rules file already exists, AmbyKit does **not** overwrite it — it
detects the existing project (an existing rules file, source files, or git history) and adds only its
own `### AmbyKit usage` section, leaving everything you wrote intact. Re-running is idempotent: the
section is updated in place, never duplicated. Before modifying an existing file it writes a
timestamped backup under `.amby/backups/`, and if you hand-edit AmbyKit's section it is left untouched
and reported as skipped. Preview any run with `--dry-run`; recover a file with
[`ambykit restore`](./cli-reference.md). Add `.amby/backups/` to your `.gitignore`.

## 2. Set your constitution (once)

Inside your assistant:

```
/amby.constitution
```

This captures durable, cross-feature principles — code quality bars, testing standards, UX and
performance expectations. Every later phase honors it. See
[the constitution](./concepts/constitution.md).

## 3. Specify a feature

```
/amby.specify Add password reset via emailed one-time link
```

Produces `specs/001-password-reset/spec.md` with user stories (`US-#`), EARS requirements (`FR-###`),
Given/When/Then acceptance criteria, and success criteria (`SC-###`). Ambiguities are flagged inline
as `[NEEDS CLARIFICATION: …]`.

## 4. Clarify, design, plan, break down

```
/amby.clarify      # answer open questions; markers get resolved in place
/amby.design       # ui.md + design-tokens.json (with a sign-off gate)
/amby.plan         # plan.md — the technical HOW
/amby.tasks        # tasks.md — ordered, dependency-aware checklist
/amby.analyze      # cross-check spec ↔ plan ↔ tasks before you build
```

Need to grow a feature that's already specced? `/amby.revise` continues the spec (or `ui.md`) **in
place** — adding stories and requirements and refining existing ones while preserving every stable
ID. Use it instead of `/amby.specify`, which starts a new feature.

## 5. Implement and track

```
/amby.implement    # work through tasks.md, checking off tasks as it goes
/amby.converge     # check the code against spec/plan/tasks; gaps become new tasks
```

Repeat `implement → converge` until converge reports **converged** — it never edits code, only
appends tasks and updates story status.

From the terminal, watch progress across the story/task graph:

```bash
npx ambykit dashboard          # overview: progress, blockers, next tasks, burndown
npx ambykit dashboard 001:US-3 # detail for one story (qualify id with the feature ref)
```

## Upgrading a 1.x project

AmbyKit 2.0 writes specs and task lists in format v2 and still reads 1.x files (until 2.1). Upgrade every tool that reads your
specs, then run `ambykit migrate --dry-run` and `ambykit migrate`; a second run changes nothing. The full path, and what a 1.x
AmbyKit loses on a v2 file, is in [Upgrade a 1.x project to 2.0](./migration.md#upgrade-a-1x-project-to-20).

## 6. Keep it current

```bash
ambykit check    # doctor: verify your integrations and report drift
ambykit update   # update the CLI, then refresh this project's generated prompts
```

## Where things live

```
.amby/constitution.md          your project principles
.amby/config.json              which tools are enabled
specs/NNN-feature/
  spec.md  ui.md  design-tokens.json  plan.md  tasks.md
AGENTS.md                      shared instructions (native to most tools)
CLAUDE.md                      Claude Code bridge (imports @AGENTS.md)
```

Next: [the workflow in detail](./workflow.md).
