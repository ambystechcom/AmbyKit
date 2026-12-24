# CLI reference

`@ambystech/ambykit`, bin name `ambykit`. Run via `npx @ambystech/ambykit <command>` or install and
use `ambykit <command>`.

## Global flags

- `--verbose` — detailed logging.
- `--dry-run` — show what would change without writing files. Every command honors it: nothing is written, no lock or
  state directory is created, no installer runs and nothing is launched. Commands that change state print a preview of
  the change (`edit`, `directive`, `activity`, `update`, `fleet start|update|claim|release|note`, `fleet status --rebuild`,
  `ambykit run <feature>`).
  Commands that reject the flag before starting include `lane merge`, `mcp`, `dashboard --interactive`, `run approve|reject`, `run pause|stop|resume`,
  multi-feature fleet runs, `--continue-run` and `--continue-fleet`.
- `--` ends option parsing. Use `ambykit edit files 001-alpha T001 -- -notes.md src/main.ts` to pass a name beginning with a hyphen.
- `--yes` — assume yes for prompts (non-interactive); skips interactive tool selection.

Use the full directory name under `specs/` when features share a number. For example, if both
`001-alpha` and `001-beta` exist, use `ambykit graph 001-alpha`. An ambiguous number in an edit,
graph query or fleet selection produces a list of candidates.

## Terminal output

The CLI adapts its output to your terminal. It colorizes and uses box-drawing glyphs on an
interactive terminal, and **degrades cleanly** everywhere else so logs and pipes stay readable:

- Piped / redirected / non-interactive (CI): plain text, no color, no control sequences.
- `NO_COLOR` set: color is dropped (glyphs and words remain).
- Terminals without extended glyphs: an ASCII fallback (`[ok]`/`x`, `#`/`-` bars) is used.
- Narrow terminals: the dashboard switches to a stacked layout (and plain text below 60 columns),
  and tables drop lower-priority columns rather than wrapping.
- `--json` output is always unstyled and byte-stable — safe to parse.

Multi-step commands (`init`, `add`, `sync`, `update`) show a spinner while working and a
created/updated/unchanged/skipped summary when done.

When a newer AmbyKit is published, an interactive command shows a yellow **"Update available"** callout
between the banner and its output, naming your installed and the latest version. It's suppressed on
non-interactive terminals and under `--json`, checks the registry at most once a day, and never blocks
on network failure. Run [`ambykit update`](#ambykit-update) to upgrade.

## `ambykit init [dir]`

Scaffold AmbyKit in a project. Creates `.amby/` (constitution + `config.json`) and `specs/`, detects
installed assistants, lets you select targets, emits their native files, and writes the shared
`AGENTS.md` (+ `CLAUDE.md` bridge for Claude Code).

**Brownfield-safe.** `init` detects whether a project already exists (an existing rules file,
non-AmbyKit source files, or a git history) and reports the mode. For rules files it **merges** rather
than overwrites: existing content is preserved and only AmbyKit's `### AmbyKit usage` section is
added/updated in place. An existing file is backed up to `.amby/backups/` before it is changed, and a
section you hand-edited is left untouched (reported as skipped). Use `--dry-run` to preview.
Re-running `init` keeps every setting in `.amby/config.json` (unknown keys included) and changes only the version stamp and
the tool selection; without `--tools` a configured project keeps its tools. A config from a newer AmbyKit is refused before
anything is written. Write `--tools=<ids>` with `=`: `--tools codex` is refused rather than read as a directory named `codex`.
For a rules-only target (Cursor CLI) the closing hint explains that it follows `AGENTS.md` instead of naming `/amby.*` commands.
Without `--tools` a new project is set up for the assistants its files show (`.cursor/` selects `cursor`, `.claude/` selects
`claude`; the full list is in [`tool-compatibility.md`](./tool-compatibility.md#project-detection-ambykit-init)); with none,
the default is `claude` and `init` says so. In scripts and CI, pass `--tools=<ids>` (for example `--tools=cursor`).

```bash
npx @ambystech/ambykit init
npx @ambystech/ambykit init . --yes
npx @ambystech/ambykit init --dry-run   # preview merges, write nothing
```

An empty `--tools=` or a list with no IDs fails before any files are created. The interactive picker retains
configured aliases such as `pi`. A dry run includes output from the default roles that initialization would install.

## `ambykit add <tool…>`

Add or refresh integration for one or more targets (see [tool compatibility](./tool-compatibility.md)
for target names). On an interactive terminal, running it with **no target** opens a multi-select
prompt (`space` toggle, `enter` confirm, `esc` cancel); non-interactively it errors with the list of
available targets instead of blocking. `init` behaves the same when `--tools` is omitted. The
selector scrolls when the list is taller than the terminal (`↑ n more` / `↓ n more`).

When you confirm a selection, `add` merges it with the tools currently in `.amby/config.json`, including
tools added while the picker was open. If the file changes again before the update is saved, check the
latest configuration and retry. A newer unsupported schema requires a CLI upgrade.

Target ids: `claude`, `claude-vscode`, `copilot`, `copilot-cli`, `opencode`, `cursor`, `cursor-cli`,
`antigravity`, `antigravity-cli`, `codex`, `gemini`, `llxprt`, `qwen`, `kilo`, `augment`, `windsurf`,
`kiro`, `pi`. Targets that share an emitter (for example `codex` and `pi`) write their files once;
`ambykit check` names the owners of each shared output.

```bash
ambykit add cursor claude
ambykit add                       # interactive tool picker (TTY only)
```

## `ambykit sync`

A malformed managed section that prevents a safe merge makes `sync`, `sync --check` and `check` exit 1 and
name the affected file. AmbyKit still preserves deliberately edited sections.

Re-emit all configured tools from the neutral source. Run after upgrading AmbyKit or editing
`.amby/` templates/prompts. Project-scoped files only by default; user-level MCP files are opt-in.

`sync` is also the **update path** for existing docs: it merges AmbyKit's section into each configured
tool's rules file non-destructively (same rules as `init` — preserve, back up, skip hand-edits), so
running it keeps your agent docs current without a full re-init.

Use `ambykit sync --include-user --dry-run` to preview home-directory files, then
`ambykit sync --include-user` to include them. `sync --check` always excludes them. Every output must
declare `project` or `user` scope and a relative path inside that root. AmbyKit rejects invalid paths
even when you omit `--include-user`. It refuses to read or replace an output through a symbolic link,
junction or hard link. The same checks protect backups, restores and legacy workflow removal.

For protected skills and legacy workflows, AmbyKit recognizes its generated notice only on the first
body line, after any frontmatter. Quoting the notice in your own instructions leaves the file protected.

```bash
ambykit sync
ambykit sync --dry-run
ambykit sync --include-user --dry-run
ambykit sync --prune-legacy
ambykit sync --check      # exit 1 and list each path if anything would change, missing .amby/templates/ files included
```

**Antigravity migration.** Antigravity retired workflows on 2026-10-19; the `antigravity` and
`antigravity-cli` targets now write skills (`.agents/skills/amby-*/SKILL.md`, the same files Codex and Pi
write). Workflow files that an earlier release generated at `.agents/workflows/amby.<phase>.md` are left
in place and reported; `--prune-legacy` backs each up under `.amby/backups/` and removes only the ones
that carry AmbyKit's generated notice, and only after the backup is verified (your own workflows are never touched;
`ambykit restore <file>` brings one back). `sync` never overwrites an existing skill file that AmbyKit did not generate. When
several targets write one skill file it is written once and reports one assistant id (`codex`, then
`antigravity`, then `antigravity-cli`).

Also installs any newly shipped templates, reference docs, and **roles** into `.amby/` (write-if-absent —
your edits are kept), warns when a role in `.amby/roles/` exceeds 150 words, and refuses to emit
when two roles share an id. Projects with roles get one native sub-agent per role for Claude Code,
OpenCode, and Copilot.

**Plugins.** `plugins` in `.amby/config.json` maps an `ambykit-emitter-*` package to the exact
version installed in the project's own `node_modules`; `sync` (and `check` and `add`) load only those, then
emit their targets like built-in ones:

```json
{ "tools": ["claude", "mytool"], "plugins": { "ambykit-emitter-mytool": "1.0.0" } }
```

`sync` prints each loaded plugin as `name@version` (and a note when it declares the 1.x plugin API). A plugin that is missing,
mis-pinned, outside the plugin-API range, malformed, or that clashes with another target is reported by name
and skipped. The other targets still sync and `sync` exits **1**. Plugin files follow the same scope
and path checks as built-in outputs. Without a `plugins` key
nothing is loaded and output is unchanged. A configured target that moved to a plugin gets a notice naming the
package (none have moved yet). See [`plugin-api.md`](./plugin-api.md), [`plugin-trust.md`](./plugin-trust.md)
and [`plugin-split.md`](./plugin-split.md).

Plugin authors test with `@ambystech/ambykit/testkit` (`checkEmitterContract`, `assertEmitterContract`, and the
`createPluginApi` helper), which checks an emitter's paths and frontmatter keys against a matrix row; a missing
row fails. The plugin API itself is `@ambystech/ambykit/plugin`.

## `ambykit restore [file]`

Project backups preserve literal underscores in path names. Legacy filenames containing `__` are ambiguous.
AmbyKit leaves those backups on disk and omits them from automatic restore. Check the original destination
before manually recovering an older copy.

When `sync --include-user` changes a home-directory file, its backup stays in `~/.ambykit/user-backups/`.
Use `ambykit restore --user` to list these copies or `ambykit restore --user .copilot/mcp-config.json` to
restore one in your home directory. Without `--user`, restore only accesses project backups.

Recover an agent-doc file (`AGENTS.md`, `CLAUDE.md`, a tool's rules file) from the timestamped backup
AmbyKit writes to `.amby/backups/` before modifying it. With no argument, lists the backups available
to restore (newest first).

```bash
ambykit restore                 # list available backups
ambykit restore CLAUDE.md       # restore the most recent backup of CLAUDE.md
ambykit restore CLAUDE.md --dry-run
```

Restoring a file that has no backup exits **1** (listing with no backups exits 0). A restore succeeds only when the file then
holds exactly the backup's bytes. If a backup cannot be written and verified, `init`, `add`, `sync` and `update` leave that
file unchanged, name the backup path and exit 1.

## `ambykit worktree <feature> | list | remove <feature>`

Per-feature **git worktrees** so several features can be worked on in parallel — by you or by
several assistants — without checkout switching. Each feature gets its own working copy at
`.worktrees/<feature>/` (gitignored) on branch `<feature>`, created from the repository's default
branch when the branch does not exist yet. Zero model tokens.

```bash
ambykit worktree 004-slug            # create .worktrees/004-slug on branch 004-slug
ambykit worktree list                # feature, branch, clean/dirty/merged, path
ambykit worktree remove 004-slug     # delete the working copy (branch is kept); --force if dirty
ambykit worktree 004-slug --dry-run  # show the git command without running it
```

Creating twice is a no-op; removing a missing one exits 0. `ambykit check` flags worktrees whose
branch is already merged. Opt in to automatic creation from `/amby.specify` by answering yes at
`ambykit init`, or set `"worktrees": true` in `.amby/config.json`. Inside a worktree, phases resolve
"the current feature" from the directory name.

## `ambykit lane <feature> | list | remove <feature> [<lane>] | merge <feature> [<lane>]`

**Parallel lanes**: split one phase's `[P]` tasks into isolated worktrees that cannot touch the same
files, then merge them back. Lane `k` of phase `p` is the worktree and branch
`.worktrees/<feature>.lane-<p>-<k>`, created from the feature branch. Each lane holds a manifest
(`.amby/lane/lane.json`, self-ignoring) listing only its tasks. Zero model tokens. Requires
`"worktrees": true` in `.amby/config.json`.

```bash
ambykit lane 015-slug                          # 2 lanes from the first phase with open [P] tasks
ambykit lane 015-slug --phase=3 --lanes=3      # choose the phase and lane count
ambykit lane 015-slug --next                   # the next stage of open tasks, sequential ones included (what `ambykit run` uses)
ambykit lane list [015-slug]                   # tasks, done/total, clean/dirty/merged, drift
ambykit lane merge 015-slug [3-1]              # merge finished lanes into the feature branch
ambykit lane remove 015-slug [3-1] [--force]   # remove working copies (branches are kept)
```

Tasks are dealt round-robin in task order. Creating is refused when the phase has path conflicts
(see `ambykit analyze`) and is a no-op when the lanes already exist. `merge` runs in the feature's
checkout, which must be clean. Check-offs that land on adjacent `tasks.md` lines are resolved
automatically (a box is ticked if either side ticked it); any other conflict aborts that lane's merge
and leaves the checkout clean. `list` reports **drift** when a lane task is missing from, or has
different paths in, the feature's current `tasks.md`.

**Sibling reads.** A `[P]` task that names a file another `[P]` task of the same stage owns (a *sibling read*, the same
pairs `ambykit analyze` warns about) would run without that file. `--next` **holds it back**: the reader is left out
of the parallel stage and planned in a later stage of the same phase, once the owner has merged. A chain resolves one
link per stage; when two tasks name each other's file, the one listed first in `tasks.md` runs first. The plan says
why, one line per held task, and `--json` adds `held` (`[{ task, waitsFor, paths }]`, absent when nothing is held):

```text
  T013 waits for T012 (it names `docs/x.md`); it runs in a later stage.
```

One-shot `ambykit lane <feature>` (without `--next`) still prepares the lanes and keeps its exit status, but prints a
**warning** per pair naming both tasks, the path and `--next`:

```text
Phase 2: T013 names `docs/x.md`, which T012 writes; they run in parallel lanes. Use `ambykit lane 015-slug --next` to run T013 after T012.
```

A phase without such a pair is planned and reported exactly as before.

## `ambykit dashboard [story-id]`

Progress view over the story/task graph, computed locally from `specs/*/` files and, for the
burndown, read-only git history (no model tokens, no network, writes nothing).

**Worktrees.** The dashboard reads the primary checkout plus every feature worktree under
`.worktrees/` (see `ambykit worktree`), and shows the same numbers wherever you run it. A worktree
contributes only its own feature's directory, which replaces the copy on the default branch. Rows
read from a worktree carry a checkout tag (`⎇`, `⎇●` dirty, `⎇⊘` merged; `wt`, `wt*`, `wt merged` in
plain output), and a **Worktrees & agents** panel lists them. Projects without worktrees look
exactly as before. A worktree that can't be read is named in a notice line.

**Agents.** Assistants report the phase and task they are on with `ambykit activity` (the phase
prompts do this). The dashboard shows them as `● active` (activity in the last 2 minutes),
`○ idle` (30 minutes) or `– stale`. Change the thresholds with
`"dashboard": { "activeMinutes": 2, "idleMinutes": 30 }` in `.amby/config.json`. In
`--interactive` mode, running CLI agents are also detected from the process list and marked `~`.
Detection reads the process list only, never sends anything, and stops when you quit.

- **No arg** — the overview, top to bottom:
  - summary cards: features, stories, tasks done/total, overall completion;
  - **story status** stacked bar with a legend (each status has its own fill pattern and glyph, so
    it reads without color);
  - **Attention** — dependency cycles and unknown references first, then blocked stories (status
    `blocked`, or a `blocked-by` story that is not done), then stories waiting on an unfinished
    `depends-on`; then open tasks that carry a `BLOCKED` marker (kind `task-blocked`) and phases
    whose last recorded Verify result failed (kind `verify-failed`, keyed `<feature>:phase-N`);
  - **Up next** — the next undone tasks whose story is not in Attention (`--next=N`, default 5);
    tasks carrying a `BLOCKED` marker are left out;
  - **burndown** — remaining vs. done tasks per day/week/month from the git history of `tasks.md`
    (the last column is your working tree); shows "No history available" outside a git repo;
  - **feature completion** — one row per feature with its bar, workflow phase (specified → designed →
    planned → tasked → implementing → done) and open `[NEEDS CLARIFICATION]` count. A feature with no
    `tasks.md` reads "not planned". A feature with open `BLOCKED` tasks shows `N blocked` on its row
    as plain text, only when N is above zero.

  Unreadable files are skipped and named in a notice line. Off a TTY (pipes, CI) the same content is
  printed as plain text.
- **`--feature=X`** — the feature view for one feature (`X` is its number, e.g. `014`, or its
  directory name): artifacts present, open clarifications, status, the story table with a
  `Waiting on` column, and Attention / Up next / burndown scoped to the feature. The `tasks.md`
  artifact line ends with `verify <passed>/<total>` when phases carry a `**Verify:**` line, plus
  `, FAILED phase N` for each phase whose last result failed.
- **`--status=X`** — narrow every widget to stories with that status.
- **`--stories`** — the previous story table (`Feat | Story | description | progress | status |
  priority | blocked-by`) with an overall roll-up.
- **`story-id`** — detail for one story. Story ids **restart per feature**, so a bare `US-3` may
  match several; qualify it with the feature ref as `NNN:US-3` (also accepts `NNN/US-3`). A bare id
  that matches more than one feature prints the matches so you can pick. A task row ends with
  `BLOCKED: <reason>` and `DEVIATION: <note>` when the task line carries those markers.
- **`--interactive`** — the overview full screen (TTY only): `tab` moves focus between Attention, Up
  next, Worktrees & agents and Feature completion, `↑`/`↓` move, `enter` opens the feature view and,
  from there, the story detail (tasks, relations, checkout and agent). `esc` goes back (on the
  overview it clears the filters), `f` filters by feature, `s` cycles the status filter, `?` shows
  the keys and glyph legend, `q` quits. The screen is **live**: a change to any checkout's specs or
  activity markers repaints within a second, keeping your place and any filter you're typing. The
  header shows `● live · 3s ago`; where file watching is unavailable it polls every 2 s
  (`◌ polling`), and if monitoring fails it shows `⚠ live paused` and `r` retries. On a
  non-interactive terminal it prints the plain overview, and nothing is watched.
- **Fleet view** (`l` in `--interactive`) — the lanes of the current fleet run (`ambykit fleet`,
  `ambykit run`), live. Each lane is a row with its assistant, state (`working`, `waiting`, `blocked`,
  `paused`, `done`, `unreported`, `unknown`, always as a word as well as a glyph), quiet time and
  directive status (`continue pending`, `pause requested`, `paused`, `obeyed`). A working lane with no
  report and no `tasks.md` change for `fleet.stallMinutes` (default 15) carries the text
  `STALLED <n>m`. The header shows the run, phase and review stage once (`QA round 1/3`,
  `architect round 2/3`, `NEEDS A DECISION`) and `+N more runs` when other runs are unfinished; story
  checkpoint gates waiting for you are listed below the lanes. Keys: `↑`/`↓` select a lane, `p` pause,
  `u` continue, `x` stop (asks `y`/`n`), `P`/`U`/`X` do the same for every lane of the run (always with
  a `y`/`n` confirmation), `a` approves a waiting gate (`←`/`→` choose between several), `esc` goes
  back, `?` lists the keys. Pause, continue and stop are written as directives for the lane's worker,
  which obeys at its next report; approving a gate is the same action as `ambykit run approve` and
  writes no directive. Without a run the view says so. It reads local files only (no network, no model
  tokens) and is loaded only under `--interactive`. When a fleet of two or more features exists (`ambykit run 030 031`),
  the fleet tab groups lanes by feature: a header per feature with its state and what it waits for (or why it is
  paused and how many features that holds), lanes under it, `←`/`→` collapse and expand a feature, and the lane and
  whole-run keys act on the feature under the cursor with the same confirmations. One feature is the view above.
- **`--icons=nerd|unicode|ascii`** — icon set. `nerd` (also `AMBYKIT_ICONS=nerd`) shows the
  worktree tag as the Nerd Font git-branch icon; agent icons stay Unicode. `ascii` uses tags like
  `[CC] Claude` and `wt`. The default is unicode when the terminal supports it. The setting can also
  live in `.amby/config.json` as `"dashboard": { "icons": "nerd" | "unicode" | "ascii" | "auto" }`
  (hand-edited, never written by the dashboard). Precedence: `--icons`, then `AMBYKIT_ICONS`, then
  `dashboard.icons`, then auto. A terminal without unicode is always ASCII. In the Fleet view `nerd`
  draws the same glyphs as `unicode`; every state also has a word.
- **`--json`** — the story list as JSON, unchanged from earlier releases.
- **`--json --overview`** — one object: `stories` (exactly the `--json` list) plus `summary`,
  `statusCounts`, `features`, `attention`, `upNext`, `burndown`, `issues` and the applied `filters`.
  Each feature has a `checkout`: `{ "kind": "main" }`, or
  `{ "kind": "worktree", "branch", "dirty", "stale" }`. A feature also has `blocked` (number of
  open tasks with a `BLOCKED` marker) and `verify` (`{ "verified", "failed", "missing" }` counts of
  phases); each key is omitted when it does not apply (`blocked` when zero, `verify` when the
  feature has no Verify lines). `attention` may contain items of kind `task-blocked` (key
  `<feature>:<task id>`) and `verify-failed` (key `<feature>:phase-N`, reason `verify failed: <why>`).
  When a fleet run is unfinished, the object also has `fleet` (run, feature, status, phase, stage,
  round, limit, needsDecision, `gates[]`, `lanes[]` with state, stalled, lastActivity and directive
  status, and `others[]`); without a run the key is absent, so the output is byte-identical to before
  (`specs/029-fleet-control-room/contracts/dashboard-json-fleet.md`). Bare `--json` is unchanged.

**Tabs, keys and the shared filter.** `--interactive` is organized as four tabs shown in a bar under the page header (whose crumb names the tab) on every screen:
`overview`, `fleet`, `graph` and `quality`. `1`-`4` (or `]` and `[`) switch between them from any screen
(`tab` still moves between panels in the overview); the active tab is bracketed and bold, and `fleet ●`, `graph ⚠` or
`quality ⚠` mark a tab with something to read first (a stalled or blocked lane, a paused feature, graph problems,
findings). `?` lists the keys for the tab you are on. `/` searches by text, `s` cycles the state filter and `esc`
clears them: one filter line under the tab bar (`/ codex   s state: all   2 of 6 match   esc clear`) applies to the
list of the tab you are on (features, lanes, stories) and is kept when you change tab; a filter that matches nothing
says so and how to clear it. `f` still filters features by number or exact name. A tab with nothing to show says what
is missing and how to get it. Under 60 columns the tab names shorten (`ovw flt gph qlt`) and the key row becomes
`1-4 tab  ? help  q quit`; with `--icons=ascii` or no unicode every new glyph has an ASCII form, and a state is
always a word first.

**Workflow metrics.** `ambykit dashboard --json --metrics` adds a `metrics` object to the `--json --overview`
output (without the flag nothing is added or loaded). It is computed from git history alone, locally, with no model
call: `phases` has the cycle time per phase (spec: first commit to the commit that sets it `ready`; plan: first
plan commit to the first tasks commit; tasks: first tasks commit to every task checked; converge: first converge run
to every gap task checked) per feature and the median, and `gap` has one point per converge run: gap tasks appended
divided by the feature's requirement count. A converge run is a `tasks.md` commit that adds tasks closing a
requirement (`(closes FR-###)`). `enough` is `false` (with a `reason`) when fewer than 3 features have a
completed phase or no converge run is recorded; `skipped` counts revisions that could not be read. Revisions are read
through the same per-file reader as everything else, so 1.x, 2.x and mixed history give the same numbers. In `--interactive` the same numbers are the **FLOW** panel in the quality tab: the typical
cycle time per phase with a bar and the three longest features, and the converge gap rate as a sparkline, the latest
value with its counts and a trend word (`improving` or `worsening` when the latest run is at least 10% below or above
the median of the earlier ones, else `flat`). It loads after the first paint, and says so when there is too little
history, no repository or no `git`.

```bash
ambykit dashboard
ambykit dashboard --json --metrics      # + cycle time per phase and converge gap rate
ambykit dashboard --interactive          # full-screen overview (TTY only)
ambykit dashboard --feature=014          # feature view
ambykit dashboard --next=10              # longer Up next list
ambykit dashboard --status=blocked
ambykit dashboard --stories              # the story table
ambykit dashboard 001:US-3               # story detail (feature-qualified)
ambykit dashboard --json                 # story list
ambykit dashboard --json --overview      # story list + every aggregate
ambykit dashboard --interactive --icons=nerd
```

## `ambykit activity <feature>`

Records that an assistant started a phase on a feature, for the dashboard's agent presence. You
rarely run it yourself: the specify, design, plan, tasks, implement and converge prompts run it,
with `--agent` already set to the tool's id. It writes
`.amby/activity/<feature>.<agent>.json` in the checkout it runs in. The directory has its own
`.gitignore`, so markers never reach git. It never fails the assistant: an unknown feature or a
missing flag is a warning, and the exit code is always 0.

```bash
ambykit activity 017 --agent=claude --phase=implement --task=T014
```

For a fleet lane (feature 025) add `--lane=<lane>` (`lane-1-2`, `1-2` or the full name), `--state=working|waiting|blocked|paused|done`
and `--run=<id>`. The marker records `lane`, `state` and `run`. The MCP tool `report_activity` uses the same writer.

A report for a run and lane goes to `.amby/activity/<run>~<feature>.<agent>~<lane>.json`. The run
prefix keeps two runs of the same lane separate. A legacy marker with no run ID can count toward
lane status only when there are no recorded runs or the selected run is the feature's only one.
Damaged run directories count toward this limit.

## `ambykit mcp`

Serves AmbyKit's state tools to an assistant over MCP on stdio (see [the MCP server](./concepts/mcp-server.md)). The assistant
starts it from the project root or a lane worktree; you do not run it by hand. stdout carries protocol messages only. Set
`"mcp": { "enabled": true }` in `.amby/config.json` and run `ambykit sync` to write each verified assistant's MCP config.

For the MCP `set_story_status` tool, a qualified story ID such as `025:US-1` must match the selected feature.

## `ambykit directive <feature> <lane> pause|resume|stop`

Tells a fleet lane to pause, resume (writes `continue`) or stop. The worker finishes its current task and obeys at its next
report. `--run=<id>` picks the run when several are unfinished. An unknown lane is refused by name. This is the one writer that
the prompts, the terminal and the dashboard all call.

```bash
ambykit directive 025 lane-1-1 pause
```

## `ambykit fleet <start|status|update|claim|release|note|directive> <feature>`

The helper `/amby.run` and its workers call, so every change to a run goes through one validated path. It
keeps no state of its own: runs, claims, notes and directives are the fleet state under `.amby/fleet/<run>/`,
and stall detection is the same one the dashboard uses.

```bash
ambykit fleet start 019 [--new]          # create run 019-...N; refuses when one is unfinished unless --new
ambykit fleet status 019 [--run=<id>] [--json] [--rebuild]
ambykit fleet update 019 --worker-start=lane-1-1 --assistant=claude --tasks=T001,T002
ambykit fleet update 019 --stage=qa | --phase=2 | --round=2 | --decision="<text>" | --done
ambykit fleet update 019 --pause[=<lane>] | --resume[=<lane>] | --stop[=<lane>]
ambykit fleet update 019 --overlap=squad --lanes=a,b --shared=<path> --writer=<path>:<lane> --order=a,b
ambykit fleet claim 019 T012 src/a.ts [--worker=<id>]   # refused, naming the owner, when held
ambykit fleet release 019 T012
ambykit fleet note 019 T012 --files=src/a.ts "one-line note"
ambykit fleet directive 019 lane-1-1 [--run=<id>]  # prints continue, pause or stop on success
ambykit fleet fleets [<fleet>] [--json]  # fleets of several features: features, runs and lanes, with causes
```

`start` creates nothing for a feature that is already done or whose spec, plan or tasks are missing or draft.

Pass `--run=<id>` to select a run when several are unfinished. `fleet directive` exits 1 without
printing an action if the run is missing, invalid or ambiguous. Stop and resolve the run before taking
another task. When the run is known and the lane has no directive, the answer is `continue`.

Both preview and launch reserve IDs in single-run and nested fleet directories, even if `run.json`
is missing or corrupt. Use `fleet status <feature> --run=<id> --rebuild` to recover a damaged record.
If a malformed Verify entry prevents a phase decision, `fleet start` reports the file and line.
Correct the entry before starting again. You can omit an optional check.

Use `--pause=lane-1-1`, `--resume=lane-1-1` or `--stop=lane-1-1` to target a lane. A bare flag applies to all
unfinished lanes. An extra positional argument fails before any directives are written. Combined updates are
validated before a restart can pause a lane. Explicit `--run` and `--continue-run` IDs must belong to the selected feature.
Dashboard confirmations expire if the selected run or its lanes change.

A claim without `--worker` uses a task-specific owner, so a second task must wait for the first to release its files.
Claims, notes and directives share locks across checkouts. If a lock is busy, wait for the writer to
finish and retry. A busy `fleet release` exits 1 and leaves the claim in place. A successful release
that reports no claims means the task held none.

`fleet status --rebuild --json` returns
`feature`, `dryRun` and a `rebuilt` array, which is empty when there is nothing to rebuild.

`status` prints the run, the next phase, each lane (state, idle time, directive, restarts left), free slots
under `fleet.concurrency`, and warnings: damaged state, a checked task that still holds claims, a lane edit
with no claim. `--rebuild` rewrites a missing or corrupt `run.json` from `tasks.md` and never touches checked
tasks. `--worker-start` is refused when no slot is free; `--restart` is refused after `fleet.restartLimit`
restarts, pausing the lane and asking a person. `--round` prints `retry` or `escalate` and, on `escalate`,
waits for a decision. Pause, resume and stop go through the same writer as `ambykit directive`.

## `ambykit run <feature>`

Run a feature's **prepared lanes** headless: one assistant per lane, in that lane's worktree, supervised,
merged and reviewed, without a person at the keyboard. **Stable from 2.0**: one fleet built two dependent features of this
repository with a verified runner ([`specs/033-stable-run-and-plugin-api/dogfood.md`](../specs/033-stable-run-and-plugin-api/dogfood.md)); what it promises is listed in [`stability.md`](./stability.md), and
`ambykit run --runners` shows where and for which versions each runner was verified). Launching processes that edit code is the riskiest thing
AmbyKit does, so nothing starts without `--yes`, and an assistant without a **verified** runner is refused.

Preview first: this prints the exact command for each lane, the caps and the budgets, and launches nothing.

```bash
ambykit run 028
```

Each of the following is a separate decision; run one only when you mean it:

| To | Run |
|---|---|
| Launch the lanes and supervise them to the end | `ambykit run 028 --yes` |
| Launch with chosen assistants, unattended, within budgets | `ambykit run 028 --yes --assistant=claude,codex --unattended --max-minutes=90 --max-tasks=20` |
| Write `launch.sh` and `launch.ps1` under `.amby/fleet/028-....scripts/`, launching nothing | `ambykit run 028 --emit-script` |
| Continue a stopped or interrupted run | `ambykit run --continue-run=028-ambykit-run.1 --yes` |
| List the headless runners, what each can do, and why one is not runnable | `ambykit run --runners [--json]` |
| Approve or reject a story checkpoint | `ambykit run approve <run> [--gate=<id>] [--reason=<text>]` or `ambykit run reject <run> …` |
| Approve moving a lane to another assistant | `ambykit run approve <run> --reassign=lane-1-1:codex` |

- **Every task, in order.** A run covers every open task of the feature, stage by stage. A stage is the next run
  of consecutive open tasks of the lowest phase, in `tasks.md` order: consecutive tasks without `[P]` run as one serial
  lane (one worker, in order), consecutive `[P]` tasks run as parallel lanes. The next stage is prepared
  (`ambykit lane <feature> --next`) only after the previous one merged, so it starts from the merged code; story
  checkpoints still come between phases. A `[P]` task that names a file another task of its stage owns is **held
  back** to a later stage of the same phase, after the owner merged (see `ambykit lane`, Sibling reads), so no lane
  works against a file that does not exist yet; this costs one more stage and review round. With no prepared lanes, `--yes` prepares the first stage; lanes prepared by
  hand (`ambykit lane`) run first. A run is named `<feature>.<n>` and starts only on this explicit request; a second
  `run` on a feature with an unfinished run refuses and points at `--continue-run`.
- **What a lane may run.** `ambykit` (its status reports) and the check commands in `fleet.allowedCommands` (default
  `npm test`, `npx vitest`, `npm run typecheck`), so a worker tests its work before ticking a task and QA runs the
  phase's Verify check. Every other shell command is refused.
- **What a lane gets.** Its task IDs, the artifacts by `@path` reference, the files it owns and the report
  protocol: nothing else is copied in. A restart lists only the tasks still unchecked.
- **Caps.** `fleet.concurrency` (default 3 in total, 2 of one assistant). Lanes beyond the cap start as slots free.
- **Stalls.** A lane with no report and no `tasks.md` change for `fleet.stallMinutes` (15) is stopped and restarted
  with its work preserved, up to `fleet.restartLimit` (2) times; then it pauses and a person decides. Waiting,
  blocked and paused lanes are never stalled. A lane moves to another assistant only with
  `approve --reassign`.
- **Review before merge.** A finished lane is reviewed by QA, then the architect, each launched as a process of the
  lane's assistant, using spec 019's verdict files (`verdicts/<lane>.<role>.<round>.json`). A failure goes back to
  the same lane's worker as finding IDs only; after `fleet.roundLimit` (3) failed rounds a person is asked. A
  lane whose phase **Verify** line failed is never merged. When a phase's last stage runs several lanes in parallel,
  each lane is judged on its own tasks and the phase's Verify line runs once, after they all merged, in the feature
  branch's checkout (`verdicts/phase-<n>.qa.<round>.json`); the result is recorded in `tasks.md`, and a failure stops
  the run until a person fixes it and continues.
- **Merges.** One lane at a time in name order, with the check-off-aware merge of `ambykit lane merge`. A real
  conflict pauses that merge and the run waits; resolve it by hand and the run carries on. A lane that ends with
  tasks open is `unfinished` and never merged.
- **Checkpoints.** When a prepared set completes a user story the run stops for `approve` (or `reject`) before
  the next set starts, unless `--unattended` was given (shown at start). The gate lives in `run.json` `gates[]`;
  the dashboard calls the same function. Non-parallel tasks of a phase are not run headless: the run reports
  them and pauses.
- **Budgets.** Wall-clock (default 120 minutes) and task events (twice the open tasks) are always enforced; a
  token ceiling (`--max-tokens`) only where the runner reports usage, and the run says so when it cannot. Going
  over stops launching, writes a `stop` directive for each running lane, records why, and terminates a lane that
  still has not reported after `fleet.stopGraceMinutes` (10). Time spent waiting for a person (at a story checkpoint
  or on a failed, paused, conflicted or escalated lane) while no lane is running is not counted against the
  wall-clock budget.
- **Directives.** `ambykit directive` (or the dashboard, or `/amby.run`) pauses, resumes or stops a lane from any
  host; the worker finishes its task and obeys at its next report, and the run records it. Ctrl-C saves and
  exits; `--continue-run` carries on and repeats no completed task.
- **State** is `.amby/fleet/<run>/`, the same layout `/amby.run` uses, so either host can inspect, pause or
  continue the other's run. Nothing is written outside the project.

### Fleets: several features at once

Name several features, or `--all-ready`, and `run` plans their lanes as **one fleet**: one command schedules the
lanes of every feature, each feature keeps its own worktree, run, gates and merge, and one supervisor owns what is
shared. One feature, however it is named or repeated, is the single run described above and behaves exactly as
before.

```bash
ambykit run 030 031 032                 # print the fleet plan (order, waits, shared files, caps, budgets); launch nothing
ambykit run 030 031 032 --yes           # start it
ambykit run --all-ready --yes           # every ready feature; the plan lists the skipped ones with reasons
ambykit run --continue-fleet=fleet-1 --yes          # resume a stopped fleet: re-plans, repeats no completed lane
ambykit run pause|stop|resume fleet-1   # one directive per lane of every feature, through spec 025's writer
ambykit fleet fleets [fleet-1] [--json] # every feature's run and lanes, why a feature is paused, what it holds
```

- **Order.** A feature waits for what it depends on: its feature-level `depends-on` (2.x frontmatter) and any story
  edge (`NNN:US-#`), read through the same per-file reader as everything else, so 1.x, 2.x and mixed projects behave
  alike. A dependency that is not in the fleet and not done, or a cycle, stops the plan before anything starts.
  If a selected feature has an unresolved feature or story dependency, planning stops before launch.
  Fix the reference or select only unrelated features.
- **Shared files.** Features that own the same file are serialized, in dependency order and then by feature
  number, and the plan names the shared files. A task with no usable ownership (no trailing path, no `files` entry,
  or a glob) is flagged by id as `unknown ownership: T###`, and its feature is treated as owning everything.
- **"Merged".** A feature is ready for what waits for it when its lanes are merged into **its own branch**. Merging a
  feature into `main` stays a person's decision. Before a dependent (or a serialized feature) starts, the finished
  feature's branch is merged into its branch and its prepared lanes are brought up to date; a conflict pauses that
  feature only and is never resolved automatically.
- **Lanes.** A feature with no worktree gets one (`ambykit worktree`) when it starts. A feature with no prepared lanes
  gets its first stage from `ambykit lane --next` when it starts (up to 2 lanes, after its dependencies are merged, so
  they branch from the merged result), and each later stage after the previous one merged, as for a single run; when
  that fails the feature pauses with the exact command to run by hand. `--continue-fleet` previews like a new fleet and
  launches only with `--yes`; it keeps the fleet's saved budgets, except those given again with `--max-minutes`,
  `--max-tasks` or `--max-tokens`, and names what changed.
- **Caps and budgets are fleet-wide.** `fleet.concurrency` (default 3 in total, 2 of one assistant) counts the lanes
  of every feature, and overrides the per-feature use of the same setting, which applies only when a feature runs
  alone. Wall-clock, task events and the token ceiling are the fleet's: task events and tokens are summed,
  wall-clock is the fleet's own elapsed time. A token ceiling is enforced only where every runner reports usage, and
  the plan says so when it cannot be.
- **Containment.** A feature whose lane pauses, conflicts or is escalated pauses, and so does everything that depends
  on it (it is *held*); independent features keep running. Resuming the lane releases the dependents. A story
  checkpoint or a merge conflict waits only its own feature.
- **State** is `.amby/fleet/fleet-<n>/`: `fleet.json` (features in planned order, what each waits for, ownership,
  a fingerprint of what the plan was made from) and the per-feature runs `<feature>.<n>/`, nested one level down.
  `report_activity` without a run finds a feature's unfinished run there. `--continue-fleet` re-plans, says which
  features changed since (edited tasks or dependencies), and continues the same runs.

`run` uses the single `fleet` object in `.amby/config.json` (`stallMinutes`, `restartLimit`, `concurrency`,
`roundLimit`, `tickSeconds`, `budgets`, `workerModel`) and adds two keys: `stopGraceMinutes` and `runners` (the
assistants lanes are spread over, in order; default the configured `tools`). Both headless runners start
**unverified** (see the matrix in `docs/tool-compatibility.md`), so `--yes` refuses them until each has been
confirmed on a live install.

### Running and resuming safely

- `run --emit-script` accepts a single feature. A fleet request with that flag is rejected even with `--yes`.
  Both launch scripts wait for the batch and exit nonzero if a worker fails.
- With no prepared lanes, `run <feature> --yes --dry-run --json` returns an empty `lanes` array,
  `wouldPrepare: true` and `launched: false`.
- Only one supervisor can claim a run. A stalled worker must exit before a replacement starts.
  If the output pipe remains open after shutdown, check the lane before resuming.
- Nonzero worker exits fail the lane even after the last checkoff. Each review needs a fresh verdict.
  Continuation tracks the active review role and round. Review tokens and completed features count toward
  the saved budgets on continuation.

## `ambykit analyze`

Validate the story dependency graph, computed locally from `specs/` (no model tokens): detects
**cycles** and **dangling references** (structural errors), and reports **blocked** vs **buildable**
stories and **orphans** (stories with no tasks). Exits non-zero on structural errors, so it can gate
CI. Complements the generative `/amby.analyze` phase.

Also checks **lane ownership**: open tasks in the same phase that declare overlapping file paths,
where at least one is `[P]`, are reported as **Lane conflicts** (by task id and path) and exit
non-zero. Open tasks with no usable path, or a glob, are listed as warnings and do not affect the
exit code.

Also checks **sibling reads** (a warning; the exit code never changes): an open `[P]` task whose description names a
path that another open `[P]` task of the same stage owns (the same path, or a path under a folder it owns) would run
against a file that its lane does not have yet. Tasks are in the same stage when they are in the same phase with no
non-parallel task between them. Paths in backticks, in plain text or with `./` in front count alike; a task's own
paths, checked-off tasks and paths no task owns are ignored. Each finding is one line under **Parallel tasks reading
a sibling's output**, for example:

```text
039-slug phase 2: T013 names `docs/x.md`, which T012 writes; both are [P] in the same stage — order T013 after T012 (drop its [P], or move it after a non-parallel task or to a later phase)
```

One line per (reading task, owning task) pair, listing every path of that owner it names. In `--json` the findings
are `lanes.reads`, entries `{feature, phase, reader, owner, paths}`, present only when there is at least one.

Also reports, as warnings only (the exit code never changes), what the task file says about itself:

- **Blocked tasks** — open tasks with a `BLOCKED: <reason>` marker, and **Deviations** — tasks with
  a `DEVIATION: <note>` marker. A `BLOCKED` marker with no reason, or on a checked task, is a
  **marker issue**.
- **Verify** — phases whose last recorded Verify result failed, and phases with no `**Verify:**`
  line (only for features that still have open tasks, grouped per feature in text). Phases are named
  `<feature>:phase-N`.

- **Test design** — for every feature that has a [`tests.md`](./artifacts/tests.md): unknown ids, requirements with no
  case and no reason, criteria with neither case nor flag, duplicate case ids, bad or missing manual reasons, more
  than 15 cases for a story and `[stale]` cases. Features without a `tests.md` print nothing.

In `--json` these are the keys `blockedTasks` (`feature`, `task`, `story`, `reason`), `deviations`
(`feature`, `task`, `note`), `markerIssues` (`feature`, `task`, `kind` `missing-reason` or
`checked-but-blocked` or `path-after-marker` (a `(file/path)` group after the marker), `message`) and `verifyIssues` (`feature`, `phase`, `title`, `kind` `missing`
or `failed`, `why` for failed). Each key is absent when it has no entries, so output for a project
without markers is unchanged.

Test design adds one more key, `testDesign`: `findings` (`feature`, `kind`, `message`, optional `ref` and `line`) and
`missing` (the features that have no `tests.md`). It is present only when at least one feature has a `tests.md`,
so a project without test design reports exactly what it did before.

- **Decisions** — when [decision records](./artifacts/decision-record.md) or `ADR-###` citations exist, a
  `decisions` section lists their problems. A **dangling citation** (an `ADR-###` with no record) is an error
  (exit 1) by default. A project that cites a record before writing it can lower that one check to a warning
  in `.amby/config.json`:

  ```json
  { "decisions": { "danglingCitation": "warning" } }
  ```

  `decisions.danglingCitation` takes `"error"` (the default) or `"warning"`; any other value is refused when the
  config is read. Under `"warning"` the citation is still listed, `--json` carries it with `"level": "warning"`
  (no new keys), and it no longer fails the exit status. Every other decision check keeps its own level.

```bash
ambykit analyze
ambykit analyze --json   # includes lanes.conflicts and lanes.declarations (lanes.reads when present)
                         # plus blockedTasks, deviations, markerIssues, verifyIssues, testDesign when present
```

## `ambykit graph [feature]`

Print the story and feature dependency graph, built once from `specs/` by the same code that `analyze`
and the dashboard use (no model tokens). A story's `depends-on`, `blocked-by` and `NNN:US-#`
references become **story edges** (kept as separate kinds); a story in feature A that depends on a story
in feature B gives a **feature edge** from A to B that records the story edges causing it. Dependencies
that name something that does not exist are **broken edges**; a dependency loop is a **cycle**. Both are
listed first and make the command exit **1**; otherwise it exits 0. With a feature (its number or
directory name) it shows only that feature and its direct neighbours, in both directions.

```bash
ambykit graph                # readable text
ambykit graph 023            # one feature and its direct neighbours
ambykit graph --json         # versioned machine shape (below)
ambykit graph --mermaid      # Mermaid flowchart: one subgraph per feature
```

`--mermaid`: `A --> B` means A depends on B, a dashed `A -.-> B` means A is blocked by B, and a thick
arrow joins two feature subgraphs for each feature edge. The syntax is checked structurally; paste it
into a Mermaid renderer to view it.

`--json` has `version` (`1`) and the keys below. Fields are only ever added, never removed or renamed
(see `specs/023-dependency-graph/contracts/graph-json.md`).

| Key | Contents |
| --- | --- |
| `nodes[]` | `id` (`NNN:US-#`), `feature` (directory), `story`, `title`, `status`, `priority` |
| `edges[]` | `from`, `to` (node ids), `kind` (`depends-on` or `blocked-by`) |
| `featureEdges[]` | `from`, `to` (feature directories), `via[]` (the causing story edges) |
| `broken[]` | `from`, `to` (as written), `kind`, `reason` (`unknown-story` or `unknown-feature`) |
| `cycles[]` | each cycle as an ordered list of node ids; a self-dependency is a cycle of one |

Output is the same for the same files whatever the directory order.

## `ambykit trace [feature] [--json] [--gate]`

Shows which requirements have tests, computed locally from `specs/` and your test files (no model
tokens, read-only). For each feature it lists every `FR-###` as covered (with the tests that cite it),
uncovered (with its text), or deliberately uncovered. It also lists **orphans** (tests citing an id that
exists in no spec), **ambiguous** citations, **skipped** tests that cite a requirement, and **uncited**
tests (no id in the name; the first 20 are shown, all are in `--json`). A feature argument is a number
or directory name and limits the report to that feature.

A qualified citation such as `019:FR-004` can still match more than one feature if two directories
share the number and define the same requirement. `trace` lists the candidate directories under
`ambiguous` and credits neither feature. Resolve the numbering conflict and update the citation.

- `--json` prints the versioned shape in `specs/024-trace/contracts/trace-json.md`; fields are only
  ever added.
- `--gate` exits 1 when any requirement is uncovered, else 0. Without it `trace` always exits 0.
- A requirement left without a test on purpose is not counted uncovered by the gate. Record it as one
  line, `uncovered: FR-### — reason`, in the feature's `tests.md` (or, without a test design, in
  `spec.md`).
- If a feature has a `tests.md` (spec 021), each designed `auto` case is reported `matched` or
  `missing` and each `manual` case is listed as `manual`.
- Tests are found as `*.test.*` / `*.spec.*` files under the project, skipping `node_modules`, `dist`,
  `coverage`, `.git`, `.worktrees`, `.amby` and `specs`. Override with
  `"trace": { "roots": ["src"], "ignore": ["fixtures"] }` in `.amby/config.json`.

### Citing requirements

A test covers a requirement when its name **begins** with the qualified id and a colon:

```ts
it("019:FR-004: rejects an empty name", () => { … });
it("019:FR-004, 020:FR-001: shared behavior", () => { … });   // several ids
```

- Use `NNN:FR-###` (feature number, then requirement). A bare `FR-004` never matches: it is reported
  ambiguous when several features define it, otherwise unqualified.
- An id anywhere but the start (`… (FR-004)`) does not cite. `skip`/`todo` tests never cover.
- Only `it`/`test` titles are read: an id in a `describe(...)` name does not cite the tests beneath it,
  and `.each` titles are not expanded.

## `ambykit migrate [feature] [--dry-run] [--diff] [--dual-write]`

Convert the 1.x `spec.md` and `tasks.md` files of this checkout to the v2 format (no model tokens). Story status, priority,
`depends-on` and `blocked-by` move into the spec's frontmatter `stories:` list and `(priority: Pn)` leaves the headings; each
phase's `(file/path)` groups and its Verify line move into one `yaml` block (`files:` and `verify:`); both files gain
`format: 2`. Prose, checkboxes, `⚠ BLOCKED:` and `↪ DEVIATION:` markers and every other byte stay as they were, in the file's own
line endings. A feature argument (number or directory name) limits it to one feature; only this checkout is touched, never
another worktree.

```bash
ambykit migrate --dry-run     # write nothing; print what would change
ambykit migrate --diff        # also print each unified diff
ambykit migrate               # convert; a second run changes nothing
ambykit migrate 023           # one feature
ambykit migrate --dual-write  # keep the 1.x lines beside the v2 data (transitional)
```

It is non-destructive by construction:

- A file it cannot convert provably is **left untouched and listed** with the reason and the fix: story metadata inside a
  sentence or a code fence, two status bullets for one story, task or Verify markup inside a code fence, two Verify lines in a
  phase, a repeated task id, mixed line endings, a byte-order mark.
- Every conversion is **read back** through the real readers and skipped if its meaning differs from the 1.x reading.
- Each file is **written once**: to a temp file in the same directory, then renamed over the original, after comparing the
  file with what was read (skipped if someone edited it meanwhile). An interrupted run leaves every file either old or new.
- Uncommitted changes in a file it converts are named in a warning before it writes.
- The config gets `schemaVersion: 2` with every setting kept. A newer or unparseable config is left unmodified and reported.

A 1.x AmbyKit reads a v2 file without an error but loses story statuses, dependencies, file ownership and Verify results, so
upgrade every tool that reads the specs before committing the migrated files, or use `--dual-write` meanwhile. See
[Migrating to the v2 spec format](./migration.md).

## `ambykit edit`

```bash
ambykit edit files <feature> <T###> <path…>
ambykit edit verify <feature> <phase> --result=passed|failed|unverified [--why=<text>]
ambykit edit status <feature> <US-#> <status>
```

Set a task's files, a phase's Verify result or a story's status in the right place for the file's format, so nobody
hand-edits YAML: a typo in a block can make a whole phase unreadable. In a v2 file it edits the phase block (`files:`,
`verify:`) or the frontmatter story entry; in a 1.x file the same command edits the trailing group, the result suffix on the
Verify line or the `**status:**` bullet. It changes only that one field, reads the file back and refuses (writing nothing) if
anything else would change. It refuses an unknown task, story, phase or feature, an invalid status or result, a glob path, and
a v2 file that already has a located format error (it names the file and line). `<phase>` is a whole phase number (`2`, or
`phase-2`); `1.5` or `2a` is refused. In a dual-write file (written by `migrate --dual-write`) the edit also updates the
1.x copy, and refuses if the two copies would disagree. Output is one line, e.g.
`T004 files set: src/a.ts`. The phase prompts use it; it takes the same per-file lock as the MCP tick and status tools.

If AmbyKit cannot identify the field safely, for example when a story has duplicate status entries,
it leaves the file alone. Fix any format error at the reported file and line before retrying. If another
writer holds the lock or saves a change after the file was read, wait for the writer to finish, review
the latest file and retry. This also protects edits made during migration.

## `ambykit check`

Doctor: verify integrations are present and well-formed and that expected assistant CLIs are
installed. Reports drift between the neutral source and emitted files, worktrees whose branch is
already merged, and role problems in `.amby/roles/` (oversized roles, duplicate ids, shipped
defaults that were deleted — `ambykit sync` reinstalls those).

It also reports problems in the [decision records](./artifacts/decision-record.md), one `[kind] message` line each,
computed by the same analysis as the `decisions` section of [`ambykit analyze`](#ambykit-analyze), so both list the
same problems at the same levels. A dangling `ADR-###` citation is an error (exit 1, no "Healthy") unless
`decisions.danglingCitation` is `"warning"` in `.amby/config.json`; warning-level problems, such as a record missing
from the index, never change the exit status. A project with no decision records and no citations sees no change;
`analyze` stays the full report.

## `ambykit update`

Update the AmbyKit CLI to the latest published version, then refresh this project's tool prompts.

When your CLI is **behind**, `update` installs the latest globally and asks you to **re-run** it — the
first run can only upgrade the CLI, and the re-run (now on the new version) regenerates the prompts. If
it can't self-update (an `npx` run, or a permissions error) it prints the exact `npm install -g`
command and leaves your install untouched. When the CLI is already current, it refreshes the configured
tools' files (a `.amby/` **and** `specs/` dir at the current directory); with nothing to do it prints
`Everything is up to date`.

```bash
ambykit update              # outdated: upgrades the CLI, then asks you to re-run
ambykit update              # current:  refreshes this project's tool prompts
ambykit update --dry-run    # preview the prompt refresh
```
