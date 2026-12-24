# Changelog

All notable changes to AmbyKit are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Release notes with full detail live on the
[GitHub releases page](https://github.com/ambystechcom/AmbyKit/releases).

Plugin authors: a line that starts with `[plugin-api]` changes the plugin API or something plugins depend on.
Every release states whether plugins are affected, with such a line or with "Plugins: not affected."
(see `docs/plugin-api.md`).

## [2.0.1] — 2026-12-24

Plugins: affected, see the `[plugin-api]` line below. The plugin API version is unchanged.

Fixes from two code audits of 2.0.0: 35 findings in the first and 91 in the second (34 high, 47 medium, 10 low).

### Security

- js-yaml is updated past a known advisory. GitHub Actions are pinned to commit SHAs, npm is pinned in CI, and Pages
  permissions are limited to the deploy job.
- Prompt, role and workflow metadata is read with a fixed YAML parser: `---js`, `---javascript` and `---coffee` headers are
  refused, and role names cannot contain `@{`, `!{` or `{{args}}`.
- Generated Claude phases no longer pre-authorize unrestricted shell, and Verify needs approval or a policy. Read-only reviewer
  roles (Claude, OpenCode, Copilot) only read files.
- Writes through symlinks, junctions or hard links, and paths that leave the project, are refused.
- The site demo listens on localhost only.

### Fixed

- A file is changed only after its backup is copied and verified; `restore` checks the restored bytes and fails when there is
  nothing to restore. Failed merges and backups are reported.
- `--dry-run` writes nothing: `edit`, `directive`, `activity`, `update`, `fleet`, `run`, `lane` merge, the MCP write tools, the
  dashboard controls and multi-feature `run --emit-script`, including the version-check cache.
- `init` and `add` keep every setting in `.amby/config.json`, refuse a config from a newer release and keep JSON numbers as
  written. `init` detects the assistants a project already uses and refuses `--tools` without a value.
- `migrate` selects features exactly, changes nothing when it refuses, leaves dual-write cleanly, and keeps annotated statuses,
  task owners, paths and globs. Story statuses stay in step between the two copies.
- Concurrent work is safe: lock records are written atomically, stale edits are refused, and fleet lanes take their locks in
  the primary checkout. Run IDs are reserved and activity files are scoped by run.
- `run` ends a process tree on Windows even when `taskkill` fails or hangs, bounds the wait for child output, keeps PowerShell
  arguments intact and returns worker and script failures in its exit code. The supervisor waits for termination before a
  restart, resumes within the saved budget and counts reviewer usage.
- Feature numbers resolve the same way in every command. The dependency graph handles overlapping cycles, ambiguous trace
  links and missing prerequisites.
- Rules-file merges keep notes after the managed footer and ignore marker examples in code fences. Workflow and skill files are
  removed or replaced only when they carry the full generated header, so a user's own files are kept.
- `sync --check` counts the artifact templates. Line endings are normalized before TOML output, and feature titles are kept as
  written.
- Site: copy buttons, table headers, small-screen layout, setup links per tool, and corrected compatibility tables.

### Changed

- Ambiguous short feature numbers, unresolved or ambiguous runs, unknown scopes and stale edits are now errors (exit 1) instead
  of a guessed target.
- `fleet` worker claims need a distinct owner (taken from the task when omitted); the worker prompt passes lane and run.
- Activity files are named `<run>~<feature>.<agent>~<lane>.json`.
- The npm package ships only the public docs, and `prepack` refuses a `dist/` with stale outputs.
- `[plugin-api]` The loader is stricter, with no API change: each distinct emitter needs its own `toolId` (a second emitter
  claiming one is not registered), output paths are compared after normalization (case-insensitive on Windows) and conflicts
  stop `sync`, file scopes other than project and user fail, and a matrix row needs a project-scoped command file with closed
  YAML frontmatter. A plugin that throws while loading no longer affects the others. See `docs/plugin-api.md`.

## [2.0.0] — 2026-12-05

Plugins: affected, see the `[plugin-api]` line below.

### Breaking changes

AmbyKit 2.0 breaks compatibility on purpose. Upgrade with
[Upgrade a 1.x project to 2.0](docs/migration.md#upgrade-a-1x-project-to-20); the entries under Added and Changed give the detail.

- **Spec format v2 and `ambykit migrate`.** Who is affected: every project with specs written by 1.x. What to do: upgrade every
  tool that reads your specs to 2.0, then run `ambykit migrate --dry-run` and `ambykit migrate`. 2.0 still reads 1.x files
  (until 2.1), but a 1.x AmbyKit loses statuses, dependencies, ownership and Verify results on a v2 file; `--dual-write` keeps both.
- **Config schema version.** Who is affected: every project with `.amby/config.json`. What to do: nothing by hand; `migrate` adds
  `"schemaVersion": 2` and keeps every setting. A config from a newer AmbyKit is left untouched and reported.
- **Node 22 or newer.** Who is affected: anyone running AmbyKit on Node 20 or older, locally or in CI. What to do: move to Node 22;
  an older Node exits with a message naming the required version.
- **`ambykit run` and its fleets.** Who is affected: scripts and CI that call `ambykit run` or read `.amby/fleet/`. What to do: rely
  only on the surface listed in `docs/stability.md`. `run` is **stable from 2.0**: one fleet built two dependent features of this
  repository with a verified runner (`specs/033-stable-run-and-plugin-api/dogfood.md`), so a change now follows the same
  deprecation policy as the plugin API. Its help, output and `--json` no longer carry a stability label.
- **Plugin API stable (2.0.0).** Who is affected: authors of emitter plugins. What to do: stop reading `PLUGIN_API_EXPERIMENTAL`
  (removed) and declare `"ambykit": { "pluginApi": "^2" }`; a `^1` plugin still loads with a one-line note. A stable name is
  deprecated in a minor release with one stderr notice and removed only in the next major (`docs/stability.md`).
- **Antigravity targets moved to an official plugin.** Who is affected: projects whose `.amby/config.json` lists `antigravity` or
  `antigravity-cli`. What to do: `npm install --save-exact @ambystech/ambykit-emitter-antigravity`, list it under `plugins`, run
  `ambykit sync` (no file changes). Until then those targets fail with the install lines and nothing they wrote is deleted.

### Added

- `ambykit analyze` warns about a **sibling read** (feature 039): an open `[P]` task whose description names a file that
  another open `[P]` task of the same stage owns, so its lane would run without that file. The warning names both tasks,
  the path and the fix (order the reader after the owner); `--json` carries it as `lanes.reads`, present only when there
  is a finding. The exit status is unchanged.
- `ambykit lane --next` (and so `ambykit run`) **holds back a sibling reader** (feature 040): a `[P]` task that names a
  file another `[P]` task of the same stage owns runs in a later stage, after that task merged; two tasks naming each
  other run in task-list order. The plan prints `T013 waits for T012 (it names \`docs/x.md\`)`, and `--json` carries
  `held`, present only when a task is held. One-shot `ambykit lane <feature>` warns about each such pair and suggests
  `--next`; it still prepares the lanes and keeps its exit status. Plans without a pair are unchanged.
- Official Antigravity plugin (feature 036): `@ambystech/ambykit-emitter-antigravity`, in `plugins/antigravity/`, provides both
  Antigravity targets (`antigravity` and `antigravity-cli`) on the stable plugin API, with output byte-identical to the
  emitters that were built in (proved by a comparison before they were removed, kept as recorded goldens, and checked with the
  shared `.agents/skills` files of Codex and Pi). **Antigravity is moved: it is no longer bundled in AmbyKit 2.0 and comes from this
  package** (see `docs/migration.md`), so a project that lists either target installs the plugin once. A moved target is listed by
  `init` and `add` as an official plugin to install first, and refused with the install lines (nothing is installed or
  written), `sync`, `check` and `update` name it and never delete what it wrote, and a bundled target that will move
  (Gemini CLI, LLxprt Code, Qwen Code, Kilo Code, Augment Code, Windsurf, Kiro) gets a one-line notice with the package that will
  replace it.
- Release tooling for the official plugins (feature 036, maintainers): plugins live in `plugins/<name>/` and are published by one extra
  workflow, `publish-plugins.yml`, from a GitHub Release tagged `plugin/<name>/v<x.y.z>`; `publish.yml` ignores those tags, `ci.yml` runs
  `npm run build:plugins`, and `scripts/plugin-release.mjs` checks the tag, the package and the plugin-API range before anything is
  published. See `docs/plugins-release.md`. Nothing is published by this change.
- Stability contract (feature 033): `docs/stability.md` lists the stable surface of `ambykit run` (flags, exit codes, printed lines,
  fleet state files, directive protocol) and of the plugin API and its test kit, with the policy for changing it (deprecate in a
  minor release with one stderr notice, remove in the next major). A test reads the list and checks every item against the
  code. A runner now records the operating systems and versions it was verified on, and is runnable only there.
- Dashboard redesign and workflow metrics (feature 032): `ambykit dashboard --interactive` is now four tabs (`overview`,
  `fleet`, `graph`, `quality`) under a tab bar, switched with `1`-`4` or `]`/`[`, with `?` listing the keys, one
  shared `/` search and `s` state filter line (with an `n of N match` count) that applies to the tab you are on, a tab
  badge when a tab has something to read first, and an empty state per tab that says how to get data. The quality tab gains the
  **FLOW** panel: cycle time per phase and the converge gap rate with a trend, computed from git history alone with no
  model call and read through the per-file reader so 1.x, 2.x and mixed history agree; `ambykit dashboard --json
  --metrics` carries the same numbers. When a fleet of two or more features exists (spec 031) the fleet tab groups lanes
  by feature, with collapse and the same lane and whole-run actions. One state vocabulary (word, glyph, color) is shared by
  every tab; narrow terminals, no color, `--icons=ascii`, resize and piped output all degrade (a state is always a word).
  One-shot and `--json` output is unchanged and never loads the tab frame, the metrics, graph or Fleet code.
- Multi-feature fleets (feature 031, stable with `run`): `ambykit run 030 031 032` or `--all-ready` plans the lanes of
  several features as one fleet and shows the plan first (nothing starts without `--yes`). A feature waits for the one it
  depends on (feature-level `depends-on` or a story edge) until that feature's lanes are merged into its branch, features that
  share a file run one after the other (the plan names the shared files and flags a task with no ownership as `unknown
  ownership: T###`), caps and budgets cover the whole fleet, and a failing lane pauses only its feature and what depends on
  it. State is `.amby/fleet/fleet-<n>/`; `--continue-fleet=<fleet>` re-plans and resumes without repeating a completed lane,
  `ambykit run pause|stop|resume <fleet>` writes a directive for every lane, and `ambykit fleet fleets [--json]` shows every
  feature's runs and lanes with the cause of a pause. A single feature runs exactly as before.
- Spec format v2 (feature 030, **breaking in 2.0**): a spec's story data (priority, status, `depends-on`, `blocked-by`) lives
  in the frontmatter `stories:` list, headings carry the title only, and each `tasks.md` phase ends with one `yaml` block
  holding `files:` (what each task owns) and `verify:` (the phase's check and last result). Both files carry `format: 2`.
  Prose, checkboxes, `[P]`/`[US#]` tags and the `⚠ BLOCKED:` / `↪ DEVIATION:` markers are unchanged. 2.0 reads 1.x and v2
  files side by side, per file, including old revisions read from git history and other branches.
- `ambykit migrate [feature] [--dry-run] [--diff] [--dual-write]` converts 1.x specs and task lists without rewriting prose. A
  file that is not provably safe is left untouched and listed with the fix, every conversion is read back before it is
  written, each file is written once (temp file, then rename) after checking nobody edited it, and a second run changes
  nothing. `--dual-write` keeps the 1.x lines beside the v2 data for tools still on 1.x. See `docs/migration.md`: a 1.x
  AmbyKit reads a v2 file without an error but loses statuses, dependencies, ownership and Verify results.
- `ambykit edit files|verify|status` sets a task's files, a phase's Verify result or a story's status in the right place for
  the file's format (1.x and v2), reads the file back, and refuses an unknown task, story or phase, an invalid status or
  result, or a glob path. The phase prompts use it, so nobody hand-edits the YAML.
- A feature can declare `depends-on: [019, 023-dependency-graph]` in its frontmatter: `ambykit graph` shows the declared
  edges (JSON `declared`, text, Mermaid) and `ambykit analyze` reports a name that matches no feature.
- `ambykit analyze` lists located problems in v2 files (file, line, kind) as `Spec format issues`; `--json` gains an
  optional `formatIssues` key. Errors exit 1; warnings never change the exit status.
- `.amby/config.json` gets a `schemaVersion` (2); a config without one is read as version 1 and only `migrate` upgrades it,
  keeping every setting. A newer or unparseable config is left unmodified and reported.

### Changed

- `ambykit run`: the `codex` runner's command is now
  `codex exec --sandbox workspace-write -c approval_policy="never" -c windows.sandbox="unelevated" --json -`; usage and
  failure are read from its JSON events, and reviewers get `--add-dir` for their verdicts. Codex stays **unverified**:
  on Windows that sandbox blocks child processes, so a Codex lane cannot run test commands (see
  `specs/033-stable-run-and-plugin-api/verification/codex-windows.md`).
- `ambykit run`: the worker, reviewer and phase-check prompts say to run each shell command on its own, with no pipes,
  chains or redirects, since a headless job is allowed each command only as a plain prefix and refuses any extra piece.
- **Node 22 or newer** (breaking): `engines` is `>=22`, CI no longer runs Node 20, and the `bin` entry checks the version
  before the CLI loads, so an older Node exits with a message naming the required version.
- Commands that read 1.x files print one line on stderr (once per run, never in `--json`) with the count and how to migrate;
  silence it with `"legacyWarning": false` in `.amby/config.json` or `AMBYKIT_LEGACY_WARNING=0`. `ambykit check` lists the
  features still on 1.x. From 2.1 1.x files are no longer read.
- The spec and tasks templates and the `/amby.specify`, `/amby.tasks`, `/amby.implement`, `/amby.revise`, `/amby.converge` and
  `/amby.run` prompts and the worker persona write v2 for new features and change statuses and Verify results through
  `ambykit edit`; `/amby.converge` is also granted `ambykit edit` in Claude Code.
- A migrated task's description no longer ends with its `(file/path)` group, so the dashboard's "Up next" lines and the
  `upNext` descriptions in `--json --overview` show the description alone.
- `ambykit run`: time a run spends waiting for a person (at a story checkpoint, or on a lane that failed, paused,
  conflicted, escalated, or ended its turn with tasks open) while no lane is running no longer counts against the
  wall-clock budget, for a single run or a fleet; the meter starts again once work resumes.
- `ambykit run --continue-fleet` now applies `--max-minutes`, `--max-tasks` and `--max-tokens` to the saved fleet budgets
  and names the change. Before, a continued fleet ignored them and stopped again at the old limit.
- `ambykit run`: when a phase's last stage runs several lanes in parallel, each lane's reviewers judge only that lane's
  tasks, and the phase's Verify line runs once, after every lane merged, in the feature branch's checkout. The result is
  recorded there (`✓ passed` or `✗ failed`); a failure stops the run for a person, and `--continue-run` checks it again.
  Before, each lane's reviewers ran the whole phase's check on a checkout that held only part of the phase.
- `ambykit run`: a lane that ends because a tool was refused names what was asked (the command, path or pattern), not only
  the tool, so you know which command to allow.
- `ambykit run resume` brings a failed lane back while the run or fleet is still going (only a resume written after the
  lane failed); before, the run had to be restarted.
- The `ambykit run` worker prompt names the test-title form `ambykit trace` counts (`NNN:FR-###:` in a plain `it`/`test`,
  not `.each`), and the QA reviewer treats a lane test without it as a finding.
- `/amby.tasks` no longer marks `[P]` a task that tests or reads the output of another task in the same phase.

- `[plugin-api]` The plugin API is **stable from 2.0** (feature 033): `PLUGIN_API_VERSION` is `2.0.0` and `PLUGIN_API_EXPERIMENTAL` is
  removed from `@ambystech/ambykit` and `@ambystech/ambykit/plugin` (a plugin that read it must stop; nothing else changes), and
  `sync` no longer prints the experimental note. `docs/stability.md` lists what is promised and how a stable name is deprecated
  and removed. 2.0 keeps everything 1.0 had and only adds, so a plugin declaring `^1` still loads, with a one-line note; a plugin
  that imported a name the API does not export is refused with the name it relied on. A plugin that uses the new
  `MCP_COMMAND` must declare `^2`.
- `[plugin-api]` Two additions to the plugin API (feature 036, an addition only): the factory
  argument and `@ambystech/ambykit/plugin` now provide `MCP_SERVER_NAME` and `MCP_COMMAND`, so an emitter whose host has a
  project MCP file can pass them to the inherited `mcpFile()` helper instead of copying the strings. The `EmittedFile` and
  `RulesContext` types were already exported. Existing plugins are unaffected.

### Changed

- A configured target that moved to a plugin whose package is not installed now fails only that target (feature 036): `sync`,
  `check` and `update` name the target, print the install and `plugins` config lines, keep processing the other targets,
  exit 1, and delete or rewrite nothing it emitted before. Before, `sync` and `update` only warned and exited 0. No built-in
  target has moved yet, so this changes nothing for a project that lists only built-in targets.

## [1.6.0] — 2026-11-18

Plugins: not affected.

### Added

- Fleet view in the interactive dashboard (feature 029): `l` opens the lanes of the current fleet run, live,
  with each lane's assistant, state, quiet time and directive status, a `STALLED <n>m` label on a lane that has
  gone quiet past `fleet.stallMinutes`, the run's review stage and round in the header, and waiting story
  gates listed below. `p`, `u` and `x` pause, continue and stop a lane (stop asks first), `P`, `U` and `X` do
  it for the whole run (always with a confirmation), and `a` approves a waiting gate through the same action
  as `ambykit run approve`. Every state is a word as well as a glyph, and the view works at any width, without
  color and off a terminal. It reads local files only and loads only under `--interactive`.
- `dashboard.icons` in `.amby/config.json` (`nerd`, `unicode`, `ascii` or `auto`), with the precedence
  `--icons`, `AMBYKIT_ICONS`, `dashboard.icons`, auto.
- `ambykit dashboard --json --overview` gains an optional `fleet` object, only while a fleet run is
  unfinished.
- `ambykit run <feature>` (feature 028, **experimental**): run a feature's prepared lanes headless, one
  assistant per lane in its own worktree. Without `--yes` it prints the exact command for each lane and
  launches nothing; `--emit-script` writes `launch.sh` and `launch.ps1`; only a verified runner is ever
  launched, and both runners start unverified (`ambykit run --runners`, matrix in
  `docs/tool-compatibility.md`). The run starts lanes under `fleet.concurrency`, restarts stalled lanes
  (`laneStatus`, up to `fleet.restartLimit`, then asks a person; moving a lane to another assistant needs
  `approve --reassign`), reviews each finished lane with QA then the architect before merging (the verdict
  files of `/amby.run`, bounded by `fleet.roundLimit`), merges one lane at a time, pauses on a real conflict,
  never merges a lane whose Verify line failed, stops at story checkpoints until `ambykit run approve` (or
  `--unattended`), and enforces wall-clock and task-count budgets (a token ceiling only where the runner reports
  usage). `--continue-run` carries on a stopped or interrupted run and repeats no completed task. State is
  `.amby/fleet/<run>/`, shared with `/amby.run`. The check-off-aware lane merge is now a core function shared
  with `ambykit lane merge`, and the `fleet` config gains `stopGraceMinutes` and `runners`.

### Changed

- The full-screen host restores the terminal when the app throws, and when the terminal closes (`SIGHUP` or
  the input ending), as well as on quit, Ctrl-C and `SIGTERM`.

## [1.5.0] — 2026-11-16

### Added

- `[plugin-api]` Emitter plugins (feature 027, **experimental** until 2.0): list a package named
  `ambykit-emitter-<name>` with an exact version under `plugins` in `.amby/config.json`, and `ambykit sync`
  loads it from the project's own `node_modules` and emits its targets like built-in ones. Nothing unlisted,
  unpinned or version-mismatched is ever loaded; a plugin that fails is reported by name, the other targets
  still sync, and `sync` exits 1. Plugin files must stay inside the project; files in the home directory need
  `--include-user`. Authors import `BaseEmitter`, `SkillsEmitter` and `TomlCommandEmitter` from
  `@ambystech/ambykit/plugin`, declare `"ambykit": { "pluginApi": "^1" }`, and test against their host's
  matrix row with `@ambystech/ambykit/testkit`. Projects with no `plugins` key behave exactly as before. No
  built-in target moves to a plugin in this release. Plugins: this is the first release of the API.
- `/amby.run` (feature 019): the 13th phase. The assistant you call it from is the lead: it starts worker
  subagents (`amby-worker`, write-capable; the review roles stay read-only), gives each only its task IDs, file
  ownership and artifacts by reference, then runs QA (the phase's Verify line, acceptance criteria and the
  `tests.md` cases) and an architect review before a phase passes. A failed review returns only finding IDs to
  the same worker; at the round limit (default 3) the lead stops and asks. State is plain files under
  `.amby/fleet/<feature>.<n>/`, so a run resumes in a new session, and pause, resume and stop are directives
  workers obey at their next report. Assistants without verified subagent support get the same prompt and the
  lead does every step in sequence. `ambykit fleet start|status|update|claim|release|note|directive` is the thin
  helper the prompt calls. Worker files are emitted for Claude Code, OpenCode and Copilot.
- AmbyKit as an MCP server (feature 025): `ambykit mcp` serves state tools over stdio so an assistant asks for
  state instead of reading files: `next_task`, `story_status`, `lane_tasks`, `lane_status`, `analyze_report`,
  validated one-line writes `tick_task` and `set_story_status`, and `report_activity`, `claim_file` and
  `post_note` for fleets. Opt-in with `"mcp": { "enabled": true }`; `ambykit sync` then adds an `ambykit` entry
  to Claude Code (`.mcp.json`), Copilot (`.vscode/mcp.json`), Cursor and Cursor CLI (`.cursor/mcp.json`) and
  Antigravity CLI (`.agents/mcp_config.json`), and, only with `--include-user`, the Copilot CLI's user-level file.
  Existing keys are preserved and a file with comments is left alone. OpenCode, the Antigravity IDE and the other
  targets are not written (their MCP format is unconfirmed); `sync` says which and why. Every phase still works from
  files when the server is absent.
- Fleet state foundation (feature 025): a `fleet` config object (`stallMinutes` 15, `restartLimit` 2,
  `concurrency`, `roundLimit`), the run record `.amby/fleet/<run>/run.json`, per-lane directives, file claims and a
  notes board in the primary checkout, and a single stall check for lanes. `ambykit directive <feature> <lane>
  pause|resume|stop` steers a lane from any host; the worker obeys at its next report.
- `ambykit activity` gains `--lane`, `--state` and `--run`: a lane's marker is `<feature>.<agent>~lane-p-k.json`, so
  two lanes of one assistant no longer overwrite each other. Without the flags the marker is unchanged.

## [1.4.0] — 2026-11-16

Not published on its own (no tag, not on npm); these changes first shipped in 1.5.0.

Plugins: not affected.

### Added

- `ambykit trace [feature] [--json] [--gate]` (feature 024): a local, read-only matrix from each `FR-###` to
  the tests that cite it. A test cites a requirement by starting its name with `NNN:FR-###:`; the report
  lists uncovered requirements, orphans, ambiguous bare ids, skipped and uncited tests, designed cases
  from `tests.md`, and `uncovered: FR-### — reason` notes. `--gate` exits 1 on uncovered requirements.
  `/amby.converge` now starts from the trace matrix, and Claude Code grants prompts a scoped shell for
  each `ambykit <verb>` they run. The dashboard shows coverage per feature next to task progress.
- Blocked markers and Verify lines (feature 020): a task line can end with `⚠ BLOCKED: <reason>` and an
  optional `↪ DEVIATION: <note>` (the glyph-less `BLOCKED:` and `DEVIATION:` forms are read the same),
  and each `tasks.md` phase ends with one `**Verify:**` line that `/amby.implement` runs before the
  checkpoint and marks with a result suffix: `✓ passed`, `✗ failed: <why>` or `? unverified`. The tasks
  template and `/amby.tasks` now emit a Verify line per phase.
- `ambykit dashboard` and `ambykit analyze` surface blocked tasks, deviations, marker problems, and
  phases that lack a Verify line or whose last Verify failed, at zero model tokens. Blocked tasks leave
  the dashboard's "Up next" list, the feature chart and feature view show plain-text counts, and
  `analyze` reports the new findings as warnings that never change its exit status.

- Test design before code (feature 021): `/amby.tasks` also writes `tests.md` in the same phase, one case per
  acceptance criterion with an automate-or-manual decision (manual only for a reason from a fixed list), each
  citing its criterion `US-n#k` and `FR-###`, with a one-line `skipped: <reason>` form (`--skip-tests`).
  `/amby.implement` builds to the cases and names tests `NNN:FR-###`, `/amby.converge` treats them as the
  expected tests, and `/amby.revise` marks cases `[stale]` or `[obsolete]`. `ambykit analyze` checks each
  feature's `tests.md` at zero model tokens (warnings only).
- `ambykit graph [feature] [--json] [--mermaid]` (feature 023): one story and feature dependency graph built from
  `specs/`, shared by `analyze` and the dashboard so all three name the same blockers. Broken references and
  cycles are listed first and exit 1. The interactive dashboard opens a graph view with `g`.
- Decision records (feature 022): `/amby.decide` writes a numbered record `.amby/decisions/ADR-###.md`
  (context, decision, alternatives, consequences) and patches the index, from any phase. It points to an
  existing record instead of duplicating one, keeps a decision that conflicts with a constitution principle
  `proposed`, and `--supersede ADR-###` marks the old record superseded on both sides. Cite decisions as
  `ADR-###`. A seventh read-only role, `security`, is installed for `/amby.review --as security`.

### Changed

- `ambykit analyze` checks decision records at zero model tokens and adds a `decisions` key to `--json`, only
  when records or `ADR-###` citations exist. A citation with no record, a supersede mismatch or loop, and an
  accepted record with a conflict are errors (exit status 1); a record missing from the index is a warning.

- `ambykit analyze --json` gains `testDesign` (`findings` and `missing`), present only when a feature has a
  `tests.md`. The `tests.md` template is installed into `.amby/templates/` by `ambykit sync`.
- The `--json` output of `dashboard --overview` and `analyze` gains new optional keys (`blockedTasks`,
  `deviations`, `markerIssues`, `verifyIssues`, and per-feature `blocked` and `verify`), present only when
  they have content. Existing keys are unchanged, and every existing `tasks.md` is read exactly as before.

## [1.3.1] — 2026-11-04

### Added

- Parallel lanes (feature 015): task lines declare the files they own, `ambykit analyze` reports
  lane conflicts (same phase, overlapping paths, at least one `[P]`) and exits non-zero, and
  `ambykit lane` splits a phase's `[P]` tasks into isolated worktrees, then lists, merges and removes
  them. Check-off-only `tasks.md` conflicts merge automatically. Lane progress shows in the
  dashboard's WORKTREES & AGENTS panel and in `--json --overview`, and counts toward the feature.
- Eight more assistants (feature 016): Gemini CLI and LLxprt Code (TOML commands), Qwen Code, Kilo
  Code and Augment Code (Markdown commands), Windsurf (workflows), Kiro (skills) and Pi (shares the
  Codex output), for eighteen selectable targets. Only formats documented by the vendor are emitted;
  Amazon Q is out of scope because it is now Kiro CLI.
- The target selector scrolls when the list is taller than the terminal.
- `ambykit check` names the owners of outputs shared by several targets.
- The dashboard recognizes the new assistants (glyph, color and process detection).
- `ambykit sync --prune-legacy` backs up and removes the workflow files that earlier releases generated
  for Antigravity (feature 018). Without it they are left in place and reported by `sync` and `check`.

### Changed

- Shared output is written once, and two targets that would write different contents to one path now
  fail with an error naming both, instead of the last one silently winning. Antigravity IDE and CLI,
  which differ only in their self-report id, keep the old behavior.
- **Antigravity IDE and CLI now emit skills** at `.agents/skills/<name>/SKILL.md` instead of
  `.agents/workflows/*.md`, which Antigravity stopped running on 2026-10-19 (feature 018). Existing
  `.agents/workflows/amby.*.md` files are not deleted unless you pass `--prune-legacy`. The files are
  shared with Codex and Pi and are written once, reporting `codex`, then `antigravity`, then
  `antigravity-cli`. In the CLI the phases appear as `/amby-specify` and so on.
- Skill files (Codex, Kiro, Pi, Antigravity) are never overwritten when the existing file was not
  generated by AmbyKit; `sync` reports it and `check` fails until it is moved.

## [1.3.0] — 2026-10-26

Live dashboard: worktree-aware, realtime, with agent presence.

### Added

- The dashboard reads every feature worktree under `.worktrees/` (feature 017), so progress made in
  a worktree shows from any checkout. Worktree rows carry a checkout tag (`⎇`, dirty `●`, merged
  `⊘`), a **Worktrees & agents** panel lists them, and `--json --overview` adds a `checkout` to each
  feature. Projects without worktrees look as before.
- `ambykit dashboard --interactive` is live: changes to any checkout's specs repaint within a second,
  keeping your place and any filter you're typing. Falls back to polling where file watching is
  unavailable; `r` retries if monitoring pauses.
- Agent presence: the new `ambykit activity` command records which assistant is on which feature
  and phase. Interactive mode also detects running CLI agents (Claude Code, Codex, OpenCode, Copilot
  CLI, Cursor CLI) from the process list.
- New interactive screens: story detail (tasks, relations, checkout and agent), a `?` help overlay,
  and empty states.
- `--icons=nerd|unicode|ascii` (or `AMBYKIT_ICONS`): Nerd Font mode shows the worktree tag as a
  git-branch icon.

### Changed

- **Phase prompts now self-report.** The specify, design, plan, tasks, implement and converge
  commands run `ambykit activity …` with the tool's id. Run `ambykit update` to pick this up; the
  step's errors are ignored, so assistants without `ambykit` on PATH are unaffected. In Claude Code,
  phases without shell access are granted only `Bash(ambykit activity:*)`.
- The interactive story view is replaced by the new story detail screen.

### Fixed

- Faster worktree resolution: git state is read concurrently, keeping one-shot output under 1 s
  with 10 worktrees on Windows.

## [1.2.0] — 2026-10-18

Dashboard overview: widgets, charts, attention, up next, and burndown.

### Added

- `ambykit dashboard` overview (feature 014): summary cards, a story-status chart, an Attention panel
  (blocked/waiting stories and dependency-graph problems), an Up next list of ready tasks
  (`--next=N`), a burndown from the git history of `tasks.md`, and a per-feature completion chart
  with workflow phase and open clarifications. Wide, narrow and plain (non-TTY) layouts; 24-bit
  color when the terminal advertises it.
- `ambykit dashboard --feature=X` feature view: artifacts, open clarifications, status, and the story
  table with a `Waiting on` column.
- `ambykit dashboard --json --overview`: the `--json` story list plus every aggregate.

### Changed

- **`ambykit dashboard` with no flags now shows the overview instead of the story table.** The table
  is still available as `ambykit dashboard --stories`; `--json` output is unchanged.
- `ambykit dashboard --interactive` opens the full-screen overview (feature view and story detail
  are reachable from it); off a TTY it prints the plain overview.
- The overview skips unreadable spec/task files and names them instead of failing.

## [1.1.1] — 2026-09-11

Packaging fix.

### Fixed

- `ambykit init` failed with `ENOENT` on `src/roles/pm.md` when installed from npm: the default
  role files were missing from the published package. A test now checks the packed tarball for
  every runtime asset.

### Changed

- The npm package now also ships `LICENSE`, `CHANGELOG.md`, and `docs/`.

## [1.1.0] — 2026-08-26

Converge, worktree isolation, and multi-agent roles.

### Added

- **`/amby.converge` phase** — checks the codebase against every `FR-###`, `SC-###`, plan decision,
  and checked-off `T###`, classifying each as covered, gap, or unverified. Appends one unchecked
  task per gap under a `## Convergence` section in `tasks.md` (`[VERIFY]` for inconclusive items)
  and marks fully covered stories `done`. Append-only and idempotent; cannot edit source.
- **`ambykit worktree`** — per-feature git worktrees (`create` / `list` / `remove`) so several
  features, or several assistants, progress side by side without checkout switching. `.worktrees/`
  is added to `.gitignore` automatically; `ambykit check` flags worktrees whose branch is merged.
- **Multi-agent roles** — each phase acts as a role defined in `.amby/roles/<id>.md` (Product
  Manager, UX Designer, Architect, Tech Lead, Developer, QA), shipped as editable defaults.
  `--as <id>` gives any phase a one-run alternative perspective. Roles are emitted as native
  sub-agents for `.claude/agents/`, `.opencode/agents/`, and `.github/agents/`.
- **`/amby.review`** — has a different role critique an artifact, returning findings keyed by stable
  ID with severity and a suggested fix. Read-only unless `--apply`. Advisory; no phase waits on it.

### Changed

- `ambykit sync` warns when a role exceeds 150 words and refuses duplicate role ids.

## [1.0.0] — 2026-07-21

First stable release.

### Added

- **Brownfield support** — `ambykit init` is non-destructive. An existing `CLAUDE.md` / `AGENTS.md`
  is preserved; AmbyKit adds and updates only its own `### AmbyKit usage` section, idempotently,
  writing a timestamped backup under `.amby/backups/` first. Hand-edited AmbyKit sections are left
  untouched and reported as skipped.
- **`ambykit restore [file]`** — rolls an agent-doc file back from its backup.
- **`--dry-run`** — preview any run.
- **`/amby.revise` phase** — continues an existing feature's spec (or `ui.md`) in place, adding and
  refining stories, requirements, and success criteria while preserving every stable ID. Makes no
  edits when the spec is already `done`.
- **`ambykit update`** — updates the CLI, then refreshes the project's generated prompts. An
  outdated-version callout is backed by a 24h cached registry lookup that never blocks the hot path.

### Changed

- `src/cli` reorganized: UI and IO grouped, `emit` moved to `core`.
- Docs cover the full nine-phase workflow and all eight CLI verbs; the docs-sync checker now keeps
  the README, `docs/`, the workflow overview, and `AGENTS.md` from drifting.
- `codex` added to the package keywords.

## [0.2.0] — 2026-07-13

### Added

- **OpenAI Codex CLI target** — `ambykit init` / `ambykit sync` emit Codex-native files: the
  `skills` command surface (`.agents/skills/amby-*/SKILL.md`) plus a native `AGENTS.md` rules file.
  `$ARGUMENTS` is rewritten to free-text prose, since Codex skills have no placeholder convention.

### Fixed

- Cross-platform path handling in `src/core/paths.ts` and `src/cli/fsops.ts`, so emitted paths and
  fs operations behave on Windows as well as POSIX. CI matrix extended to cover it.

## [0.1.1] — 2026-07-11

Packaging fixes.

## [0.1.0] — 2026-07-11

Initial release: the enhanced terminal UI and the AmbyKit documentation site.

[Unreleased]: https://github.com/ambystechcom/AmbyKit/compare/v1.6.0...HEAD
[1.6.0]: https://github.com/ambystechcom/AmbyKit/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/ambystechcom/AmbyKit/compare/v1.3.1...v1.5.0
[1.4.0]: https://github.com/ambystechcom/AmbyKit/compare/v1.3.1...v1.5.0
[1.3.1]: https://github.com/ambystechcom/AmbyKit/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/ambystechcom/AmbyKit/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/ambystechcom/AmbyKit/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/ambystechcom/AmbyKit/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/ambystechcom/AmbyKit/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/ambystechcom/AmbyKit/compare/v0.2.0...v1.0.0
[0.2.0]: https://github.com/ambystechcom/AmbyKit/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/ambystechcom/AmbyKit/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/ambystechcom/AmbyKit/releases/tag/v0.1.0
