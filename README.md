<p align="center">
  <img src="https://raw.githubusercontent.com/ambystechcom/AmbyKit/main/public/ambykit_logo.png" alt="AmbyKit" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@ambystech/ambykit"><img src="https://img.shields.io/npm/v/@ambystech/ambykit" alt="npm version"></a>
  <a href="https://github.com/ambystechcom/AmbyKit/actions/workflows/ci.yml"><img src="https://github.com/ambystechcom/AmbyKit/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://ambykit.ambystech.io/"><img src="https://img.shields.io/badge/docs-live-EE1199" alt="Docs"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A522-5FA04E" alt="Node >= 22">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license">
</p>

<h1 align="center">AmbyKit 2.0</h1>

<p align="center">
  <b>Spec-Driven Development that specs your UI too, and builds it as a team.</b><br>
  Write what you want once. AmbyKit turns it into a spec, a UI design, a plan and an ordered task list,<br>
  then lets your AI assistants build it in parallel lanes, reviewed and merged.
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/ambystechcom/AmbyKit/main/public/demo.gif" alt="One ambykit init emits native commands for Claude Code, Cursor, and Copilot at once" />
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#whats-new-in-20">What's new</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#build-as-a-team">Build as a team</a> ·
  <a href="#supported-assistants">Assistants</a> ·
  <a href="https://ambykit.ambystech.io/">Docs</a>
</p>

---

## Quick start

Run it with npx (nothing to install; use the same prefix for later commands):

```bash
npx @ambystech/ambykit init
```

Or install it, then initialize:

```bash
npm install -g @ambystech/ambykit
```

```bash
ambykit init
```

Node 22 or newer. No Python toolchain, no separate installer: it is an npm package. `init` is **non-destructive**: an existing
`CLAUDE.md` or `AGENTS.md` is backed up and kept, and AmbyKit only adds its own `### AmbyKit usage` section (`ambykit restore`
rolls a file back).

Then, inside your assistant:

```text
/amby.constitution   once: your project's guiding principles
/amby.specify        describe a feature → spec.md (user stories + EARS requirements)
/amby.design         the UI: ui.md + design-tokens.json
/amby.plan           the technical plan
/amby.tasks          an ordered, dependency-aware task list
/amby.implement      build it (or /amby.run, or `ambykit run` to build it as a team)
```

> **Upgrading from 1.x?** 2.0 moves specs to format v2. Upgrade every tool that reads your specs first (a 1.x AmbyKit loses
> statuses, ownership and Verify results on a v2 file), then:
>
> ```bash
> ambykit migrate --dry-run   # what would change; nothing is written
> ambykit migrate             # convert; a second run changes nothing
> ```
>
> 2.0 still reads 1.x files until 2.1. Full path: [Upgrade a 1.x project to 2.0](./docs/migration.md#upgrade-a-1x-project-to-20).

## What's new in 2.0

| | |
|---|---|
| **Build as a team, headless** | `ambykit run` is stable. Each lane gets its own assistant and worktree; QA and an architect review; lanes merge; you approve the story checkpoints. |
| **Multi-feature fleets** | `ambykit run 030 031` (or `--all-ready`) plans several features as one fleet. A feature waits for the one it depends on. |
| **Spec format v2** | Story status, file ownership and Verify results live in small YAML blocks that tools update safely with `ambykit edit`. `ambykit migrate` converts 1.x projects, with dry-run, diff and dual-write. |
| **A redesigned dashboard** | `ambykit dashboard --interactive` has four tabs (overview, fleet, graph, quality), one search and filter line, and workflow metrics from your git history. |
| **Stable plugin API** | Emitter plugins get a compatibility promise ([`docs/stability.md`](./docs/stability.md)). Antigravity now ships as an official plugin. |
| **Node 22** | The minimum runtime, checked at start-up with a clear message. |

All of it is in the [changelog](./CHANGELOG.md). AmbyKit 2.0 was released only after it passed its own gate: its specs migrated
to v2, and one fleet built two dependent features of this repository with no task work by a person.

## Why AmbyKit

AI coding assistants build better software when they start from good requirements. AmbyKit gives you a rigorous,
tech-agnostic workflow **and** one source of truth that compiles to each assistant's native format.

- **UI is a first-class artifact.** `/amby.design` writes a UI spec plus real design tokens, the part other spec frameworks
  skip. Your assistant builds the interface you described, not the one it guessed.
- **WHAT before HOW.** `spec.md` holds user stories and testable requirements with no tech decisions; `plan.md` holds the
  technical approach.
- **Parallel by design.** Every feature gets its own git worktree (`ambykit worktree`), and every phase's parallel tasks get
  conflict-free lanes (`ambykit lane`), so several assistants work side by side.
- **Specs stay true.** `/amby.converge` checks the code against the spec and appends gap tasks; `ambykit trace` shows which
  requirements have tests; `ambykit analyze` catches cycles, blockers and lanes that would collide.
- **Author once, emit per tool.** One neutral source becomes native commands and rules for 14 assistants
  ([see how](#supported-assistants)).

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ambystechcom/AmbyKit/main/public/readme/workflow-dark.png">
  <img src="https://raw.githubusercontent.com/ambystechcom/AmbyKit/main/public/readme/workflow-light.png" alt="The AmbyKit workflow: thirteen phases from Constitution to Run. Constitution runs once per project; Specify, Design, Plan, Tasks and Implement always run; Clarify, Revise, Analyze, Converge, Review, Decide and Run run only when needed.">
</picture>

The everyday path is `/amby.specify` → `/amby.design` → `/amby.plan` → `/amby.tasks` → `/amby.implement`. Reach for the rest
when you need them: `/amby.clarify` resolves open questions, `/amby.revise` extends a spec in place, `/amby.analyze` checks
coverage and consistency, `/amby.converge` checks the code against the spec, `/amby.review` has another role critique an
artifact, `/amby.decide` records an `ADR-###`, and `/amby.run` builds the tasks as a team. What each phase writes:
[`docs/workflow.md`](./docs/workflow.md).

Requirements are **user stories** (`US-#`), **EARS** functional requirements (`FR-###`) and **Given/When/Then** acceptance
criteria. Stories carry a priority and `depends-on` / `blocked-by`, so work is ordered and blocked; tasks (`T###`) own their
files, so parallel work never collides.

## Build as a team

```bash
ambykit run 001                    # preview: the lanes, the exact command for each, caps and budgets; nothing starts
ambykit run 001 --yes              # launch, supervise, review and merge, stage by stage
ambykit run 001 002 --yes          # a fleet: 002 waits for 001 if it depends on it
ambykit run approve 001-feature.1  # a person approves a story checkpoint
```

- **Every task, in order.** Serial tasks run as one lane; `[P]` tasks run as parallel lanes, each in its own worktree. The next
  stage starts from the merged code.
- **Reviewed before it merges.** A QA reviewer and an architect judge each lane; a failing lane goes back to its worker, and
  after the round limit it waits for a person.
- **Safe by default.** Nothing starts without `--yes`; a lane may run only `ambykit` and the check commands in
  `fleet.allowedCommands`; budgets cap minutes, tasks and tokens; `pause`, `resume` and `stop` go through
  `ambykit directive`.
- **Verified runners only.** `ambykit run --runners` lists them. Claude Code is verified today; others are refused until a
  live check passes ([`docs/tool-compatibility.md`](./docs/tool-compatibility.md)).

Watch it live in `ambykit dashboard --interactive`, fleet tab. Details: [`ambykit run`](./docs/cli-reference.md) and the
[stability promise](./docs/stability.md).

## Track progress

```bash
ambykit dashboard                 # one-shot progress over the story and task graph
ambykit dashboard --interactive   # tabs: 1 overview · 2 fleet · 3 graph · 4 quality; / search, s filter, ? keys
ambykit dashboard 001:US-3        # one story (story ids restart per feature, so qualify them)
ambykit graph --mermaid           # the story and feature dependency graph
ambykit trace 001                 # which requirements have tests
```

## Supported assistants

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ambystechcom/AmbyKit/main/public/readme/architecture-dark.png">
  <img src="https://raw.githubusercontent.com/ambystechcom/AmbyKit/main/public/readme/architecture-light.png" alt="AmbyKit architecture: one neutral source in src/templates and src/prompts; ambykit sync runs per-tool emitters that write native files for Claude Code, GitHub Copilot, Cursor, OpenCode, Codex and more. Antigravity is an official plugin, installed separately.">
</picture>

**Built in:** Claude Code (CLI + VS Code), GitHub Copilot (VS Code + CLI), OpenCode, Cursor (+ CLI), Codex CLI and Pi.
**Official plugin:** Antigravity (IDE + CLI), `@ambystech/ambykit-emitter-antigravity` (install it once, see
[`docs/plugins.md`](./docs/plugins.md)). **Bundled for now, moving to plugins:** Gemini CLI, Windsurf, Qwen Code, Kiro,
Kilo Code, Augment Code and LLxprt Code. Exact paths and formats: [`docs/tool-compatibility.md`](./docs/tool-compatibility.md).

Missing yours? [Open a request](https://github.com/ambystechcom/AmbyKit/issues/new/choose), or [write a plugin](./docs/writing-a-plugin.md)
on the stable [plugin API](./docs/plugin-api.md): a target is a thin `BaseEmitter` subclass. Available plugins are listed in
[`docs/plugins.md`](./docs/plugins.md).

## How AmbyKit compares

The honest version. [GitHub Spec-Kit](https://github.com/github/spec-kit) is the big one in this category and it is genuinely
good: if you want the widest assistant coverage and the largest community, use it. AmbyKit is the choice when the UI matters,
you want assistants to build in parallel, and you live in the Node ecosystem.

| | AmbyKit | GitHub Spec-Kit | Kiro |
|---|---|---|---|
| UI design phase + design tokens | ✅ `ui.md` + `design-tokens.json` | ❌ | ❌ (`design.md` is architecture) |
| Native git worktree isolation | ✅ `ambykit worktree` | ❌ [open issue](https://github.com/github/spec-kit/issues/1476); third-party forks | ❌ |
| Cross-role artifact review | ✅ `/amby.review`, findings by ID, `--apply` patches in place | Role "bundles" for setup, no review phase | ❌ |
| Dependency-graph dashboard | ✅ `ambykit dashboard` / `analyze` | ❌ | ❌ |
| Code-vs-spec drift check | ✅ `/amby.converge` | ✅ `/speckit.converge` | ❌ |
| Brownfield / revise in place | ✅ `/amby.revise` | ✅ evolving-specs guide | ✅ |
| EARS requirements | ✅ | ✅ | ✅ |
| **Assistants supported** | **14 assistants / 18 targets** | **37 integrations** | self-contained |
| Runtime | Node ≥ 22, `npx` | Python 3.11+, `uv`/`pipx` | proprietary IDE + CLI |
| License | MIT | MIT | proprietary (Crew is Apache 2.0) |
| Maturity | young, v2.0 | very large community | AWS-backed, paid tiers |

*AmbyKit's column is current as of v2.0.0; the other columns were last checked at v1.1.0, and competitors move fast.
Corrections are welcome via [issue](https://github.com/ambystechcom/AmbyKit/issues) or PR.*

## CLI

| Area | Command | What it does |
|---|---|---|
| **Set up** | `ambykit init [dir]` | Scaffold `.amby/`, pick tools, emit their files + `AGENTS.md`/`CLAUDE.md` |
| | `ambykit add <tool…>` | Add or refresh one tool's integration |
| | `ambykit sync` | Re-emit every configured tool from the neutral source |
| | `ambykit check` | Doctor: verify the integrations and report drift |
| | `ambykit restore [file]` | Restore an agent-doc file from its `.amby/backups/` backup |
| | `ambykit update` | Update the CLI, then refresh this project's prompts |
| **Specs** | `ambykit migrate [feature]` | Convert 1.x specs and task lists to v2, safely (`--dry-run`, `--diff`, `--dual-write`) |
| | `ambykit edit <files\|verify\|status> <feature> …` | Set a task's files, a phase's Verify result or a story's status without hand-editing |
| | `ambykit analyze` | Validate the dependency graph (cycles, blockers, orphans) and lane file ownership |
| | `ambykit trace [feature]` | Show which requirements have tests (tests cite `NNN:FR-###`); `--json`, `--gate` |
| | `ambykit graph [feature]` | Print the story and feature dependency graph (`--json`, `--mermaid`) |
| **Parallel work** | `ambykit worktree <feature>` | An isolated working copy per feature (`list`, `remove`) |
| | `ambykit lane <feature>` | Split a phase's `[P]` tasks into conflict-free lanes (`list`, `merge`, `remove`, `--next`) |
| | `ambykit run <feature…>` | Build the lanes headless: preview, `--yes` to launch, supervise, review and merge; fleets of features |
| | `ambykit directive <feature> <lane>` | Tell a lane to `pause`, `resume` or `stop` (obeyed at its next report) |
| | `ambykit fleet <verb> <feature>` | Start, inspect and update a fleet run (used by `/amby.run` and its workers) |
| | `ambykit activity <feature>` | Record which assistant works on a feature (run by the phase prompts) |
| **See** | `ambykit dashboard [story-id]` | Progress over the story and task graph; `--interactive` for the tabs |
| | `ambykit mcp` | Serve state tools (next task, story status, tick, report, claim) to an assistant over MCP; opt in with `mcp.enabled` |

Every command and flag: [`docs/cli-reference.md`](./docs/cli-reference.md). What `ambykit run` and the plugin API promise
not to break, and how a stable name is deprecated: [`docs/stability.md`](./docs/stability.md).

## Contributing

AmbyKit is built with AmbyKit: its own features are specced, planned and tasked under [`specs/`](./specs/), and its own
assistant files are generated by `ambykit sync`. See [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`AGENTS.md`](./AGENTS.md)
and [`docs/contributing.md`](./docs/contributing.md). Changes are logged in [`CHANGELOG.md`](./CHANGELOG.md). MIT licensed.
