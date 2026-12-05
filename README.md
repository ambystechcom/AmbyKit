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

# AmbyKit

**Spec-Driven Development that specs your UI too.** Most SDD frameworks take you from user stories
straight to a technical plan and leave the interface to the model's imagination. AmbyKit adds a
first-class design phase — `ui.md` plus a real `design-tokens.json` — between the *what* and the
*how*, then emits native commands and rules for every AI coding assistant your team uses.

<p align="center">
  <img src="https://raw.githubusercontent.com/ambystechcom/AmbyKit/main/public/demo.gif" alt="One ambykit init emits native commands for Claude Code, Cursor, and Copilot at once" />
</p>

## Quick start

```bash
npx @ambystech/ambykit init     # scaffold .amby/ and pick your assistants
# — or install it —
npm install -g @ambystech/ambykit
ambykit init
```

Node ≥ 22. No Python toolchain, no separate installer — it's an npm package.

**Upgrading from 1.x?** AmbyKit 2.0 moves specs to format v2: run `ambykit migrate --dry-run`, then `ambykit migrate`.
See [Upgrade a 1.x project to 2.0](./docs/migration.md#upgrade-a-1x-project-to-20).

Already have a project? `init` is **non-destructive** — an existing `CLAUDE.md`/`AGENTS.md` is
preserved (and backed up); AmbyKit only adds/updates its own `### AmbyKit usage` section. Re-run
`ambykit sync` any time to keep it current, or `ambykit restore` to roll a file back.

Then, inside your AI assistant, walk the workflow:

```bash
/amby.constitution   # one-time: set your project's guiding principles
/amby.specify        # describe a feature → spec.md (user stories + EARS requirements)
/amby.clarify        # resolve open questions
/amby.revise         # continue an existing spec — add and refine in place
/amby.design         # UI spec + design-tokens.json
/amby.plan           # technical plan
/amby.tasks          # ordered, dependency-aware task list
/amby.implement      # build it
/amby.converge       # verify the code against the spec; append gap tasks, repeat until converged
/amby.review         # have another role (QA, Architect, PM…) critique an artifact, findings by ID
/amby.decide         # record a decision as ADR-###, cited by ID, checked by analyze
/amby.run            # build a feature as a team: workers, QA and architect review, resumable
```

Track progress from the terminal:

```bash
ambykit dashboard
ambykit dashboard 001:US-3   # story ids restart per feature — qualify with the feature ref
```

📖 Full documentation: **[ambykit.ambystech.io](https://ambykit.ambystech.io/)**

## Why

AI coding assistants build better software when they start from good requirements. AmbyKit gives you
a rigorous, tech-agnostic SDD workflow **and** a single source of truth that compiles to each tool's
native format.

- **UI is a first-class artifact.** `/amby.design` produces a UI spec plus design tokens — the part
  every other spec framework skips. Your assistant builds the interface you described, not the one
  it guessed.
- **WHAT before HOW.** `spec.md` captures user stories + testable requirements with no tech
  decisions; `plan.md` captures the technical approach separately.
- **Parallel work is built in.** `ambykit worktree` gives each feature its own git worktree, so
  several features — or several assistants — run side by side without checkout switching.
- **Author once, emit per tool.** One neutral source → Claude Code, OpenCode, GitHub Copilot (VS Code + CLI), Cursor (+ CLI), Antigravity (IDE + CLI), Codex CLI, Gemini CLI, Windsurf, Qwen Code, Kiro, Kilo Code, Augment Code, LLxprt Code and Pi.

## How AmbyKit compares

The honest version. [GitHub Spec-Kit](https://github.com/github/spec-kit) is the big one in this
category and it is genuinely good — if you want the widest assistant coverage and the largest
community, use it. AmbyKit is the choice when the UI matters and you live in the Node ecosystem.

| | AmbyKit | GitHub Spec-Kit | Kiro |
|---|---|---|---|
| UI design phase + design tokens | ✅ `ui.md` + `design-tokens.json` | ❌ | ❌ (`design.md` is architecture) |
| Native git worktree isolation | ✅ `ambykit worktree` | ❌ [open issue](https://github.com/github/spec-kit/issues/1476); third-party forks | ❌ |
| Cross-role artifact review | ✅ `/amby.review`, findings by ID, `--apply` patches in place | Role "bundles" for setup, no review phase | ❌ |
| Dependency-graph dashboard | ✅ `ambykit dashboard` / `analyze` | ❌ | ❌ |
| Code-vs-spec drift check | ✅ `/amby.converge` | ✅ `/speckit.converge` | ❌ |
| Brownfield / revise in place | ✅ `/amby.revise` | ✅ evolving-specs guide | ✅ |
| EARS requirements | ✅ | ✅ | ✅ |
| **Assistants supported** | **6 families / 10 targets** | **37 integrations** | self-contained |
| Runtime | Node ≥ 22, `npx` | Python 3.11+, `uv`/`pipx` | proprietary IDE + CLI |
| License | MIT | MIT | proprietary (Crew is Apache 2.0) |
| Maturity | young, v2.0 | very large community | AWS-backed, paid tiers |

**Why not just Spec-Kit?** If breadth of assistant support is your constraint, use Spec-Kit — it
covers far more tools. Pick AmbyKit if you want the design phase, per-feature worktrees, and an
install that's one `npx` away instead of a Python toolchain.

*AmbyKit's column is current as of v2.0.0; the other columns were last checked at v1.1.0, and competitors move fast — corrections welcome via
[issue](https://github.com/ambystechcom/AmbyKit/issues) or PR.*

## The workflow

| Phase | Command | Output |
|---|---|---|
| Governance (once) | `/amby.constitution` | `.amby/constitution.md` |
| Specify (WHAT/WHY) | `/amby.specify` | `specs/NNN-feature/spec.md` |
| Clarify | `/amby.clarify` | resolves `[NEEDS CLARIFICATION]` markers |
| Revise | `/amby.revise` | continues `spec.md` / `ui.md` in place |
| **Design (UI)** | `/amby.design` | `ui.md` + `design-tokens.json` |
| Plan (HOW) | `/amby.plan` | `plan.md` (+ `data-model.md`, `contracts/`) |
| Tasks | `/amby.tasks` | `tasks.md` |
| Analyze | `/amby.analyze` | cross-artifact consistency report |
| Implement | `/amby.implement` | executes `tasks.md` |
| Converge | `/amby.converge` | checks code vs spec/plan/tasks; appends gap tasks to `tasks.md` |
| Review | `/amby.review` | cross-role critique of any artifact; `--apply` patches in place |
| Decide | `/amby.decide` | numbered decision records in `.amby/decisions/`, cited as `ADR-###` |
| Run | `/amby.run` | worker subagents, QA and architect review; run state in `.amby/fleet/` (helper: `ambykit fleet`) |

Requirements use **user stories** (`US-#`) + **EARS** functional requirements (`FR-###`) +
**Given/When/Then** acceptance criteria. Stories carry `priority` and `depends-on`/`blocked-by` so
work can be ordered and blocked; `ambykit dashboard` reports progress across the story/task graph.

## Supported tools

**Built in:** Claude Code (CLI + VS Code), GitHub Copilot (VS Code + CLI), OpenCode, Cursor (+ CLI), Codex CLI and Pi.
**Official plugin:** Antigravity (IDE + CLI), `@ambystech/ambykit-emitter-antigravity` (install it once, see
[`docs/migration.md`](./docs/migration.md)). **Bundled for now, moving to plugins:** Gemini CLI, Windsurf, Qwen Code, Kiro,
Kilo Code, Augment Code and LLxprt Code (sixteen selectable built-in targets plus the plugin's two). See [`docs/tool-compatibility.md`](./docs/tool-compatibility.md).

Antigravity uses skills (`.agents/skills/`), since it retired workflows on 2026-10-19. If you synced with an
earlier release, run `ambykit sync --prune-legacy` to remove the old `.agents/workflows/amby.*.md` files.

Missing yours? [Open a request](https://github.com/ambystechcom/AmbyKit/issues/new/choose) — a new
target is a thin `BaseEmitter` subclass.

## CLI

| Command | Description |
|---|---|
| `ambykit init [dir]` | Scaffold `.amby/`, pick tools, emit their files + `AGENTS.md`/`CLAUDE.md` |
| `ambykit add <tool…>` | Add/refresh one tool's integration |
| `ambykit sync` | Re-emit all configured tools from the neutral source |
| `ambykit dashboard [story-id]` | Progress view over the story/task graph |
| `ambykit analyze` | Validate the dependency graph (cycles, blockers, orphans) and lane file ownership |
| `ambykit graph [feature]` | Print the story and feature dependency graph (`--json`, `--mermaid`); broken edges and cycles exit 1 |
| `ambykit check` | Doctor: verify integrations |
| `ambykit restore [file]` | Restore an agent-doc file from its `.amby/backups/` backup |
| `ambykit update` | Update the CLI to the latest, then refresh this project's prompts |
| `ambykit worktree <feature>` | Isolated working copy per feature (`list`, `remove`) for parallel work |
| `ambykit lane <feature>` | Split a phase's `[P]` tasks into conflict-free parallel lanes (`list`, `merge`, `remove`) |
| `ambykit activity <feature>` | Record which assistant works on a feature (run by the phase prompts) |
| `ambykit trace [feature]` | Show which requirements have tests (tests cite `NNN:FR-###`); `--json`, `--gate` |
| `ambykit mcp` | Serve state tools (next task, story status, tick, report, claim) to an assistant over MCP; opt-in with `mcp.enabled` |
| `ambykit directive <feature> <lane>` | Tell a fleet lane to `pause`, `resume` or `stop` (obeyed at its next report) |
| `ambykit run <feature>` | Run the prepared lanes headless: print the commands, `--yes` to launch, supervise, review and merge |
| `ambykit migrate [feature]` | Convert 1.x specs and task lists to the v2 format, safely (`--dry-run`, `--diff`, `--dual-write`); a second run changes nothing; 1.x files are still read until 2.1 |
| `ambykit edit <files\|verify\|status> <feature> …` | Set a task's files, a phase's Verify result or a story's status without hand-editing the file (1.x and v2) |

See [`docs/cli-reference.md`](./docs/cli-reference.md). What `ambykit run` and the plugin API promise not to break,
and how a stable name is deprecated, is in [`docs/stability.md`](./docs/stability.md).

## Contributing

AmbyKit is built with AmbyKit — see [`CONTRIBUTING.md`](./CONTRIBUTING.md),
[`AGENTS.md`](./AGENTS.md), and [`docs/contributing.md`](./docs/contributing.md).
Changes are logged in [`CHANGELOG.md`](./CHANGELOG.md). MIT licensed.
