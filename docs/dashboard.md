# Dashboard

The dashboard shows where every feature stands: stories and tasks done, what is blocked, what to build next, which
worktrees and assistants are active, and how the work has burned down. It reads `specs/*/` locally (and, for the
burndown and metrics, read-only git history), spends no model tokens, uses no network and writes nothing. It also reads
every feature worktree under `.worktrees/`, so progress made in a worktree shows up from any checkout.

```bash
ambykit dashboard --interactive
```

`--interactive` opens a full-screen view on a terminal that updates live as files change; on a non-interactive
terminal it prints the plain overview instead. Every flag and the `--json` output are in the
[CLI reference](./cli-reference.md#ambykit-dashboard-story-id).

- [The overview tab](#the-overview-tab) · [Tabs](#tabs) · [Search and filter](#search-and-filter) · [Keys](#keys) ·
  [Live updates](#live-updates)
- [Fleet view](#fleet-view) · [Graph tab](#graph-tab) · [Quality tab](#quality-tab) ·
  [Workflow metrics](#workflow-metrics) · [Icons](#icons)

![The overview tab of the interactive dashboard on the AmbyKit repository: counts of features, stories and tasks, a story status bar, the attention and up-next panels, worktrees and agents, and a weekly burndown chart.](../site/src/assets/dashboard/overview.png)

## The overview tab

The overview opens first. From top to bottom:

- **Counts**: features, stories and tasks, done and open, and the share of tasks complete.
- **Story status**: one bar for every story by state (done, in progress, ready, draft). Each state has its own fill
  pattern and glyph, so it reads without color.
- **Attention**: dependency cycles and unknown references, blocked stories and what each one waits on, tasks marked
  `BLOCKED`, and phases whose last Verify failed.
- **Up next**: the next unchecked tasks you can start, with who they are assigned to.
- **Worktrees and agents**: each feature worktree (`⎇`, `⎇●` with uncommitted changes, `⎇⊘` merged) and the assistant
  working in it: `● active`, `○ idle` or `– stale` from `ambykit activity` reports, and `~` for a CLI agent found in
  the process list.
- **Burndown**: total and remaining tasks per period, read from the git history of each `tasks.md`.
- **Feature completion**: one row per feature with its bar, workflow phase and open clarifications.

`tab` and `⇧tab` move between panels, `↑` `↓` move within one, and `⏎` opens the selected item: a feature view, and
from there a story's detail (tasks, relations, checkout and agent). `esc` goes back.

## Tabs

A tab bar sits under the header on every screen: `overview`, `fleet`, `graph` and `quality`. Press `1`-`4`, or `]` and
`[`, to switch. The active tab is bracketed and bold. A mark after a tab name means it has something to read first:
`fleet ●` for a stalled or blocked lane or a paused feature, `graph ⚠` for graph problems, `quality ⚠` for findings.

## Search and filter

Press `/` to search feature names, or `f` to filter by a feature number or exact name. `s` cycles the state filter.
The filter is one line under the tab bar and applies to the list of the tab you are on (features, lanes, stories); it
is kept when you change tab. `esc` clears it.

![The overview filtered by the search "dashboard": the filter line reads "/ dashboard  s state: all  3 of 42 match  esc clear", and every panel now counts only the three matching features.](../site/src/assets/dashboard/filter.png)

A filter that matches nothing says so and how to clear it, and a tab with nothing to show says what is missing and how
to get it.

## Keys

Press `?` on any tab to list its keys and the glyph legend. Any key closes the list.

![The keys overlay for the overview tab, listing the tab, panel, move, open, filter, search, status, graph, fleet, quality, clear, retry and quit keys, with the legend for worktree, agent and assistant icons.](../site/src/assets/dashboard/help.png)

| Key | Does |
| --- | --- |
| `1`-`4`, `]`, `[` | Switch tabs from any screen |
| `tab`, `⇧tab` | Next or previous panel in the overview |
| `↑` `↓`, `⏎` | Move and open |
| `/` | Search feature names |
| `f` | Filter by feature number or exact name |
| `s` | Cycle the state filter |
| `g`, `l`, `c` | Jump to the graph, fleet or quality tab |
| `esc` | Clear the search and filter, or go back |
| `r` | Retry live updates when they are paused |
| `?` | List the keys for this tab |
| `q` | Quit |

Under 60 columns the tab names shorten (`ovw flt gph qlt`) and the key row becomes `1-4 tab  ? help  q quit`. Without
color or Unicode every glyph has an ASCII form, and a state is always a word as well as a glyph.

## Live updates

A change to any checkout's specs or activity markers repaints the screen within a second, keeping your place and any
filter you are typing. The header shows `● live · 3s ago`. Where file watching is unavailable the dashboard polls every
2 seconds (`◌ polling`); if monitoring fails it shows `⚠ live paused`, and `r` retries.

## Fleet view

While a fleet run is unfinished (`ambykit fleet` or `ambykit run`), the fleet tab shows its lanes live. Press `2` or
`l`.

![The fleet tab during a QA round: three lanes, two Claude and one Codex, with their state, quiet time and directive; the third lane is labelled STALLED 22m.](../site/src/assets/dashboard/fleet.png)

Each row is a lane: its assistant; its state (`working`, `waiting`, `blocked`, `paused`, `done`, `unreported` or
`unknown`, always a word as well as a glyph); how long it has been quiet; and its directive status (`continue pending`,
`pause requested`, `paused`, `obeyed`). A working lane with no report and no `tasks.md` change for
`fleet.stallMinutes` (default 15) is labelled `STALLED <n>m`. The header shows the run, its phase and review stage
(`QA round 1/3`, `architect round 2/3`, `NEEDS A DECISION`), and `+N more runs` when other runs are unfinished. Story
gates waiting for you are listed under the lanes.

| Key | Does |
| --- | --- |
| `↑` `↓` | Select a lane |
| `p`, `u`, `x` | Pause, continue or stop the selected lane (stop asks `y`/`n` first) |
| `P`, `U`, `X` | The same for every lane of the run; always asks |
| `a` | Approve a waiting gate (`←`/`→` choose between several), the same action as `ambykit run approve` |
| `esc` | Back to the overview |

Pause, continue and stop are written as directives the lane's worker obeys at its next report; approving a gate writes
no directive. Confirmations expire if the selected run or its lanes change.

When a fleet covers two or more features (`ambykit run 030 031`), the tab groups lanes by feature: a header per feature
with its state and what it waits for (or why it is paused), the lanes under it, and `←`/`→` to collapse and expand a
feature. The lane and whole-run keys act on the feature under the cursor.

The view reads local files only, works without color and at any width, and is loaded only under `--interactive`.
`ambykit dashboard --json --overview` carries the same data as an optional `fleet` object while a run is unfinished.

## Graph tab

Press `3` (or `g` from the overview) for the dependency graph of the open stories: how many can be built now, the
critical path, and for each story whether it is buildable or what blocks it. `↑` `↓` select a story and the panel
under the list shows what it is blocked by and what it blocks; `⏎` opens its feature.

![The graph tab on the AmbyKit repository: 49 open stories, 16 buildable, the critical path 028:US-3 to 034:US-2, a list of stories marked buildable or blocked, and the details of the selected story.](../site/src/assets/dashboard/graph.png)

The same graph, without the full screen, is [`ambykit graph`](./cli-reference.md#ambykit-graph-feature).

## Quality tab

Press `4` (or `c` from the overview) for requirement coverage and findings. **Uncovered requirements** lists each
feature's requirements that have no test, under the feature with a `cov n/m` count. **Analyze findings** follows: graph
problems, blocked tasks and failed verifications, the same class of problem
[`ambykit analyze`](./cli-reference.md#ambykit-analyze) reports. `/` searches and `s` filters by state.

![The quality tab listing uncovered requirements by feature, for example "001 core-and-claude-emitter cov 1/5" followed by the four requirements without coverage.](../site/src/assets/dashboard/quality.png)

### Workflow metrics

The quality tab ends with the **FLOW** panel: the typical cycle time per phase with a bar and the three longest
features, and the converge gap rate as a sparkline with the latest value, its counts and a trend word (`improving` or
`worsening` when the latest run is at least 10% below or above the median of the earlier ones, else `flat`). It loads
after the first paint, and says so when there is too little history, no repository or no `git`. The same numbers come
from `ambykit dashboard --json --metrics`; the [CLI reference](./cli-reference.md#ambykit-dashboard-story-id) defines
each field.

## Icons

The dashboard uses Unicode icons by default (`⎇` for a worktree, `✸ Claude`, `◎ Codex`, …) and ASCII tags (`wt`,
`[CC] Claude`) where Unicode isn't supported. If your terminal font is a [Nerd Font](https://www.nerdfonts.com/), you
can switch the worktree tag to the git-branch icon (`oct-git_branch`, U+F418). Agent icons stay Unicode in every mode,
because older Nerd Fonts lack the brand glyphs; in the fleet view `nerd` draws the same glyphs as `unicode`.

| Way | Scope |
| --- | --- |
| `ambykit dashboard --interactive --icons=nerd` | One run |
| `AMBYKIT_ICONS=nerd` environment variable | Every run where it's set |
| `"dashboard": { "icons": "nerd" }` in `.amby/config.json` | Everyone who uses the project |

The flag wins over the variable, and the variable wins over the config, so `--icons=unicode` turns Nerd icons off for
one run, and `--icons=ascii` forces ASCII tags. The config value is `nerd`, `unicode`, `ascii` or `auto` (the default:
Unicode where the terminal supports it); you edit it by hand and the dashboard never writes it. A terminal without
Unicode is always ASCII. To set the variable for every new terminal:

```powershell
# Windows (PowerShell); open a new terminal afterwards
[Environment]::SetEnvironmentVariable("AMBYKIT_ICONS", "nerd", "User")
```

```bash
# macOS / Linux: add to ~/.zshrc or ~/.bashrc
export AMBYKIT_ICONS=nerd
```

Whether Nerd icons render depends on each person's terminal font, and `.amby/config.json` is shared through git, so set
`dashboard.icons` only when the whole team shares a font. Anyone can still override it with the variable or the flag.
