import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { BaseCommand, flag, stringFlag, type CliOptions } from "./base-command.js";
import { banner } from "./ui/banner.js";
import { readBurndown, scopeOf } from "../core/burndown.js";
import {
  canonicalStoryId,
  computeDashboard,
  displayKey,
  type StoryProgress,
  type TaskLine,
} from "../core/dashboard.js";
import { readProjectPresence, thresholdsFrom, type Thresholds } from "../core/activity.js";
import { readTasks } from "../core/spec-format/dispatch.js";
import { matchAgents, type AgentMatch } from "../core/agents.js";
import { allCheckouts, readProjectFeatures, type ProjectCheckouts } from "../core/checkouts.js";
import { loadConfig } from "../core/config.js";
import type { Burndown, Checkout, FeatureSnapshot, Filters, ParseIssue } from "../core/overview-types.js";
import { applyFilters, computeOverview } from "../core/overview.js";
import { fleetJson } from "../core/fleet-view/json.js";
import { readFleet } from "../core/fleet-view/read.js";
import type { FleetsView } from "../core/fleet/fleet-view.js";
import { packageVersion } from "../core/paths.js";
import { maxPeriodsFor } from "./ui/dashboard/burndown-chart.js";
import type { HeaderMeta } from "./ui/dashboard/cards.js";
import { layoutMode } from "./ui/dashboard/layout.js";
import { renderFeatureView, renderOverview } from "./ui/dashboard/render-overview.js";
import { TOKENS } from "./ui/dashboard/tokens.js";
import { progressCell, renderTable, statusCell } from "./ui/table.js";
import type { Cell } from "./ui/types.js";
import { iconMode } from "./ui/capabilities.js";
import { resolveIconMode } from "./ui/icons.js";
import type { AmbyConfig } from "../core/types.js";
import { LIVE_TOKENS } from "./ui/dashboard/live-tokens.js";
import type { PresenceView } from "./ui/dashboard/worktrees-panel.js";
import { guardedScanner, listAgentProcesses } from "./ui/interactive/agent-scan.js";
import { runFullscreen } from "./ui/interactive/fullscreen.js";
import { liveTargets, targetsSignature, watchProject, type ProjectWatcher, type WatchMode } from "./ui/interactive/live.js";
import {
  applyData,
  initOverviewTui,
  isOverviewDone,
  reduceOverviewTui,
  renderOverviewTui,
  selectedFleetView,
  type OverviewTuiData,
  type OverviewTuiState,
} from "./ui/interactive/overview.js";

/** Periods for the plain series line and for `--json --overview` (a 100-column panel). */
const PLAIN_PERIODS = 12;
const JSON_PERIODS = maxPeriodsFor(100);

export class DashboardCommand extends BaseCommand {
  readonly name = "dashboard";
  readonly summary = "Progress view over the story/task graph.";
  readonly usage =
    "ambykit dashboard [story-id] [--interactive] [--stories] [--next=N] [--json [--overview] [--metrics]] [--status=X] [--feature=X] [--icons=nerd|unicode|ascii]";

  protected async execute(opts: CliOptions): Promise<number> {
    let root = this.projectRoot(opts.cwd);
    const filters: Filters = { feature: stringFlag(opts, "feature"), status: stringFlag(opts, "status") };
    if (!this.applyIcons(opts, root)) return 1;

    const storyArg = opts.positionals[0];
    if (storyArg) {
      const issues: ParseIssue[] = [];
      const stories = computeDashboard(root, issues);
      this.reportIssues(issues);
      return this.detail(root, stories, storyArg, flag(opts, "json"));
    }

    const upNextCap = this.upNextCap(opts);
    if (upNextCap === null) return 1;

    if (flag(opts, "json")) {
      const stories = this.legacyStories(root, filters);
      if (!flag(opts, "overview") && !flag(opts, "metrics")) {
        this.info(JSON.stringify(stories, null, 2));
        return 0;
      }
      const doc = (await this.overviewJson(root, filters, upNextCap, stories)) as Record<string, unknown>;
      // Feature 032 (FR-010/FR-011): metrics are opt-in and additive; nothing is added, or loaded, without the flag.
      if (flag(opts, "metrics")) {
        const { readMetrics } = await import("../core/metrics/index.js");
        doc["metrics"] = readMetrics(root);
      }
      this.info(JSON.stringify(doc, null, 2));
      return 0;
    }

    if (flag(opts, "stories")) {
      const stories = this.legacyStories(root, filters);
      if (stories.length === 0) {
        this.info("No user stories found. Run /amby.specify to create one.");
        return 0;
      }
      this.renderTable(stories);
      return 0;
    }

    // The overview reads every checkout (017 FR-001) through `readFeatures`, which skips unreadable files (FR-014).
    const { features, issues, checkouts } = await readProjectFeatures(root);
    root = checkouts.primary.root;
    if (filters.feature && applyFilters(features, { feature: filters.feature }).length === 0) {
      this.error(`Feature ${filters.feature} not found.`, "Use its number (e.g. 014) or its directory name.");
      return 1;
    }
    const meta = this.meta(root);
    // Opt-in interactive view — only on a real terminal; otherwise fall back to one-shot (FR-016).
    if (flag(opts, "interactive") && this.dryRun) {
      this.error("Interactive dashboard controls cannot be used with --dry-run.", "Omit --interactive to inspect the dashboard.");
      return 1;
    }
    if (flag(opts, "interactive") && this.caps.isTTY) {
      return this.interactive(root, { features, issues, meta, upNextCap }, filters, checkouts);
    }

    const plain = layoutMode(this.caps) === "plain";
    const burndown = this.burndown(root, features, filters, plain ? PLAIN_PERIODS : maxPeriodsFor(this.caps.columns));
    const overview = computeOverview(features, filters, { upNextCap }, issues);
    // One-shot output reads self-reported markers only; the process scan is interactive-only (FR-017).
    const marked = readProjectPresence({ checkouts, features, matches: [], now: Date.now(), thresholds: this.thresholds(root) });
    const presence = marked.byFeature.size > 0 ? { ...marked, now: Date.now() } : undefined;
    const extra = presence ? { presence } : {};
    if (filters.feature) {
      const feature = featureInScope(features, filters);
      this.info(renderFeatureView(this.caps, { overview, feature, meta, burndown, ...extra }));
      return 0;
    }
    this.info(renderOverview(this.caps, { overview, meta, burndown, ...extra }));
    return 0;
  }

  /** Presence thresholds: `.amby/config.json` `dashboard`, else the token defaults (C-1). */
  private thresholds(root: string): Thresholds {
    return thresholdsFrom(readConfig(root), {
      activeMinutes: LIVE_TOKENS.time["active-min"],
      idleMinutes: LIVE_TOKENS.time["idle-min"],
    });
  }

  /**
   * Icon set (features 017, 029): `--icons` > `AMBYKIT_ICONS` > `dashboard.icons` > auto-detect (FR-011). The flag is
   * validated here as before; the rest of the precedence is the pure `resolveIconMode`. Config is only read, never written.
   */
  private applyIcons(opts: CliOptions, root: string): boolean {
    const icons = stringFlag(opts, "icons");
    if (icons !== undefined && icons !== "nerd" && icons !== "unicode" && icons !== "ascii") {
      this.error(`--icons expects nerd, unicode or ascii, got '${icons}'.`, "e.g. ambykit dashboard --icons=nerd");
      return false;
    }
    const { mode } = resolveIconMode({ flag: icons, env: process.env["AMBYKIT_ICONS"], config: readConfig(root)?.dashboard?.icons, caps: this.caps });
    if (mode === iconMode(this.caps)) return true;
    const { icons: _drop, ...rest } = this.caps;
    this.caps = mode === "unicode" ? rest : { ...rest, icons: mode };
    return true;
  }

  /** The legacy story list, filtered as `--json` and `--stories` always have been. */
  private legacyStories(root: string, filters: Filters): StoryProgress[] {
    const issues: ParseIssue[] = [];
    let stories = computeDashboard(root, issues);
    this.reportIssues(issues);
    if (filters.status) stories = stories.filter((s) => s.status === filters.status!.toLowerCase());
    if (filters.feature) stories = stories.filter((s) => s.feature === filters.feature);
    return stories;
  }

  /** Name skipped files on stderr, so `--json` stdout stays valid JSON (FR-014). */
  private reportIssues(issues: ParseIssue[]): void {
    for (const i of issues) this.warn(`skipped ${i.file}: ${i.reason}`);
  }

  /** `--next=N` (R-4): a positive integer, else the token default. Prints an error and returns null. */
  private upNextCap(opts: CliOptions): number | null {
    const raw = opts.flags["next"];
    if (raw === undefined) return TOKENS.component["up-next-item"]["max-items"];
    const n = typeof raw === "string" ? Number(raw) : Number.NaN;
    if (!Number.isInteger(n) || n < 1) {
      this.error(`--next expects a positive whole number, got '${String(raw)}'.`, "e.g. ambykit dashboard --next=10");
      return null;
    }
    return n;
  }

  private meta(root: string): HeaderMeta {
    const home = homedir();
    const cwd = root.startsWith(home) ? `~${root.slice(home.length)}` : root;
    return { crumb: [], cwd, version: packageVersion() };
  }

  /**
   * Burndown over the filtered features (FR-018/019). A scope that lives entirely in one worktree reads
   * that worktree's history, which follows its branch (017 FR-006); otherwise the primary checkout's.
   */
  private burndown(root: string, features: FeatureSnapshot[], filters: Filters, maxPeriods: number): Burndown {
    const scoped = applyFilters(features, filters);
    const { scope, current } = scopeOf(scoped, Boolean(filters.status));
    const roots = new Set(scoped.map((f) => checkoutRoot(root, f)));
    const historyRoot = roots.size === 1 ? [...roots][0]! : root;
    return readBurndown({ root: historyRoot, scope, current, maxPeriods, minPoints: TOKENS.component.burndown["min-points"] });
  }

  /** `--json --overview` (FR-012, contracts/dashboard-json.md): bare-`--json` stories plus aggregates. */
  private async overviewJson(root: string, filters: Filters, upNextCap: number, stories: StoryProgress[]): Promise<unknown> {
    const { features, issues, checkouts } = await readProjectFeatures(root);
    const o = computeOverview(features, filters, { upNextCap }, issues);
    const fleet = readFleet(checkouts.primary.root);
    return {
      stories,
      summary: o.summary,
      statusCounts: o.statusCounts,
      // Each feature's source checkout (017 FR-007), without the machine-local path.
      features: o.features.map((r) => ({ ...r, checkout: checkoutJson(r.checkout) })),
      attention: o.attention,
      upNext: o.upNext,
      burndown: this.burndown(checkouts.primary.root, features, filters, JSON_PERIODS),
      issues: o.issues,
      filters: { feature: filters.feature ?? null, status: filters.status ?? null, next: upNextCap },
      // Feature 029: only when a fleet run exists, so output without one is byte-identical to before (FR-013).
      ...(fleet ? { fleet: fleetJson(fleet) } : {}),
    };
  }

  private renderTable(stories: StoryProgress[]): void {
    this.info(banner(this.caps));
    // Higher priority = kept longer when the terminal is narrow; drops Blocked-by → Prio → Feat first.
    const columns = [
      { header: "Feat", min: 3, priority: 50 },
      { header: "Story", min: 5, priority: 100 },
      { header: "Description", min: 8, priority: 80 },
      { header: "Progress", min: 15, priority: 90 },
      { header: "Status", min: 6, priority: 70 },
      { header: "Prio", min: 4, priority: 40 },
      { header: "Blocked-by", min: 6, priority: 30 },
    ];
    const rows: Cell[][] = stories.map((s) => [
      s.featureRef,
      s.displayId,
      truncate(s.title, 30),
      progressCell(s.tasksDone, s.tasksTotal),
      statusCell(s.status || "-"),
      s.priority || "-",
      s.blockedBy.length ? s.blockedBy.join(",") : "-",
    ]);
    this.info(renderTable(this.caps, { columns, rows, width: this.caps.columns }));

    const totalTasks = stories.reduce((n, s) => n + s.tasksTotal, 0);
    const doneTasks = stories.reduce((n, s) => n + s.tasksDone, 0);
    const pct = totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100);
    this.info("");
    this.info(`Overall: ${stories.length} stories · ${doneTasks}/${totalTasks} tasks · ${pct}%`);
  }

  /**
   * Launch the full-screen overview (US-5), live (feature 017, US-2/US-3): a watcher re-reads every
   * checkout on change, a heartbeat refreshes "ago" text, presence and the agent scan, and `stop()`
   * releases all of it on exit (FR-016). Assumes a TTY (checked by the caller).
   */
  private async interactive(
    root: string,
    base: Omit<OverviewTuiData, "burndownFor">,
    filters: Filters,
    initialCheckouts: ProjectCheckouts,
  ): Promise<number> {
    const cache = new Map<string, Burndown>();
    let maxPeriods = maxPeriodsFor(this.caps.columns);
    let checkouts = initialCheckouts;
    let matches: AgentMatch[] = [];
    const thresholds = this.thresholds(root);
    const presenceOf = (features: FeatureSnapshot[], now: number): PresenceView => ({
      ...readProjectPresence({ checkouts, features, matches, now, thresholds }),
      now,
    });
    const withBurndown = (d: Omit<OverviewTuiData, "burndownFor">): OverviewTuiData => ({
      ...d,
      burndownFor: (f) => {
        const key = JSON.stringify([f.feature ?? null, f.search ?? null, f.status ?? null]);
        if (!cache.has(key)) cache.set(key, this.burndown(root, d.features, f, maxPeriods));
        return cache.get(key)!;
      },
    });
    // Feature 023 (FR-015): the graph view is loaded only here, on the interactive path, never one-shot or --json.
    const { graphViewApi } = await import("./ui/dashboard/graph-view.js");
    // Feature 029 (FR-012): the Fleet view is likewise loaded only here, never one-shot or --json.
    const { fleetViewApi } = await import("./ui/dashboard/fleet-view.js");
    // Feature 032: the tabbed frame's grouped Fleet tab and spec 031's fleets, also interactive-only.
    const { fleetTabApi } = await import("./ui/dashboard/fleet-tab.js");
    const { fleetsView } = await import("../core/fleet/fleet-view.js");
    const readFleets = (at: string, now?: number): FleetsView | null => {
      try {
        return fleetsView(at, now);
      } catch {
        return null;
      }
    };
    const terminalRows = (): number => process.stdout.rows ?? 24;
    let data = withBurndown({
      ...base,
      graphView: graphViewApi,
      fleetView: fleetViewApi,
      fleetTab: fleetTabApi,
      tabs: true,
      fleets: readFleets(initialCheckouts.primary.root),
      fleet: readFleet(initialCheckouts.primary.root),
      rows: terminalRows(),
      presence: presenceOf(base.features, Date.now()),
    });

    let update: ((fn: (s: OverviewTuiState) => OverviewTuiState) => void) | null = null;
    let watcher: ProjectWatcher | null = null;
    let heartbeat: NodeJS.Timeout | null = null;
    let stopped = false;
    const scan = guardedScanner(() => listAgentProcesses());

    const setLive = (mode: WatchMode): void =>
      update?.((s) => ({ ...s, now: Date.now(), live: { mode, lastChange: s.live?.lastChange ?? Date.now() } }));

    let armed = "";
    const arm = (): void => {
      watcher?.stop();
      const targets = liveTargets(checkouts);
      armed = targetsSignature(targets);
      watcher = watchProject(targets, refresh, undefined, { onMode: setLive });
    };
    // A worktree came or went, or a watched dir appeared after we armed (FR-011).
    const rearmNeeded = (): boolean => watcher?.mode !== "paused" && targetsSignature(liveTargets(checkouts)) !== armed;

    // Re-read every checkout and swap the data in, keeping cursors and input (FR-010–FR-012).
    // Reads are async, so overlapping refreshes can finish out of order: only the latest one applies.
    let generation = 0;
    const refresh = async (): Promise<void> => {
      if (stopped) return;
      const mine = ++generation;
      try {
        const read = await readProjectFeatures(root);
        if (stopped || mine !== generation) return;
        checkouts = read.checkouts;
        const prev = data;
        cache.clear();
        const now = Date.now();
        data = withBurndown({ ...prev, features: read.features, issues: read.issues, presence: presenceOf(read.features, now), fleet: readFleet(checkouts.primary.root, now), fleets: readFleets(checkouts.primary.root, now), rows: terminalRows() });
        if (rearmNeeded()) arm();
        update?.((s) => ({ ...applyData(s, prev, data), now, live: { mode: watcher?.mode ?? "paused", lastChange: now } }));
      } catch {
        setLive("paused");
      }
    };

    // Heartbeat (FR-014, FR-027): clears the changed highlight, ages presence, and scans for agents.
    const beat = (): void => {
      if (stopped) return;
      if (rearmNeeded()) {
        arm();
        void refresh();
      }
      const now = Date.now();
      // The heartbeat also re-reads the run, so a quiet lane crosses the stall limit on screen without a file change (029 SC-002).
      data = withBurndown({ ...data, presence: presenceOf(data.features, now), fleet: readFleet(checkouts.primary.root, now), fleets: readFleets(checkouts.primary.root, now), rows: terminalRows() });
      update?.((s) => ({ ...s, now, changed: new Set(), changedTasks: new Set() }));
      void scan().then((found) => {
        if (stopped || found === null) return;
        const next = matchAgents(found, allCheckouts(checkouts), process.pid);
        // The scan returns a moment after the beat's own repaint: repaint again only when who is working changed,
        // so a quiet heartbeat paints once, not twice.
        const changed = JSON.stringify(next) !== JSON.stringify(matches);
        matches = next;
        data = withBurndown({ ...data, presence: presenceOf(data.features, Date.now()) });
        if (changed) update?.((s) => ({ ...s }));
      });
    };

    await runFullscreen({
      initial: { ...initOverviewTui(filters), live: { mode: "watching", lastChange: Date.now() } },
      render: (s) => renderOverviewTui(this.caps, { ...data, rows: terminalRows() }, s),
      reduce: (s, key) => {
        // `r` restarts monitoring when it is paused (ui.md LiveIndicator).
        if (key.name === "r" && s.input === null && s.live?.mode === "paused") {
          arm();
          void refresh();
          return { ...s, live: { mode: watcher?.mode ?? "paused", lastChange: Date.now() } };
        }
        const next = reduceOverviewTui({ ...data, rows: terminalRows() }, s, key);
        // Feature 029 (FR-006, FR-009): the pure reducer only records the confirmed intent; it is performed here, through
        // 025's directive writer or 028's approveGate, and the run is re-read so the row shows the result at once.
        // In the grouped Fleet tab (feature 032) the intent belongs to the feature under the cursor, so its run is the target.
        const target = next.view === "fleet" && next.fleet?.intent ? selectedFleetView(data, next) : null;
        if (next.view === "fleet" && next.fleet?.intent && target) {
          const out = fleetViewApi.perform(checkouts.primary.root, target, next.fleet.intent);
          data = withBurndown({ ...data, fleet: readFleet(checkouts.primary.root), fleets: readFleets(checkouts.primary.root) });
          return { ...next, fleet: { ...next.fleet, intent: null, notice: out.message } };
        }
        return next;
      },
      isDone: isOverviewDone,
      start: (u) => {
        update = u;
        arm();
        setLive(watcher!.mode);
        heartbeat = setInterval(beat, LIVE_TOKENS.time["heartbeat-s"] * 1000);
        // History is read after the first frame, so the burndown shows "computing" then fills in place.
        setImmediate(() => {
          if (stopped) return;
          data.burndownFor(filters);
          u((s) => ({ ...s, burndownReady: true }));
          beat();
          // Feature 032 (US-4): metrics load after the first paint on their own async git reads, so nothing waits on
          // them; a failure becomes a state, not an exception, and the other views keep working.
          data = withBurndown({ ...data, metricsState: { status: "loading" } });
          void import("../core/metrics/index.js")
            .then(({ readMetricsAsync }) => readMetricsAsync(checkouts.primary.root))
            .then((metrics) => ({ status: "ready", metrics }) as const)
            .catch(() => ({ status: "failed" }) as const)
            .then((metricsState) => {
              if (stopped) return;
              data = withBurndown({ ...data, metricsState });
              update?.((s) => ({ ...s }));
            });
        });
      },
      resize: (columns) => {
        this.caps = { ...this.caps, columns };
        maxPeriods = maxPeriodsFor(columns);
        cache.clear();
      },
      stop: () => {
        stopped = true;
        watcher?.stop();
        if (heartbeat) clearInterval(heartbeat);
        update = null;
      },
    });
    return 0;
  }

  private detail(
    root: string,
    stories: StoryProgress[],
    storyArg: string,
    asJson: boolean,
  ): number {
    const matches = resolveStories(stories, storyArg);
    if (matches.length === 0) {
      this.error(`Story ${storyArg} not found.`);
      return 1;
    }
    if (matches.length > 1) {
      // Story ids restart per feature, so a bare id can match several. Ask the user to qualify.
      this.error(`Ambiguous story '${storyArg}' — it exists in ${matches.length} features:`);
      for (const m of matches) this.info(`  ${displayKey(m)}  (${m.feature})`);
      this.info(`Qualify it, e.g. \`ambykit dashboard ${displayKey(matches[0]!)}\`.`);
      return 1;
    }
    const story = matches[0]!;
    const tasks = tasksForStory(root, story);
    if (asJson) {
      this.info(JSON.stringify({ ...story, tasks }, null, 2));
      return 0;
    }
    this.info(`${displayKey(story)} — ${story.title}`);
    this.info(`  feature:    ${story.feature}`);
    this.info(`  status:     ${story.status || "-"}   priority: ${story.priority || "-"}`);
    this.info(`  progress:   ${story.tasksDone}/${story.tasksTotal} tasks (${story.percent}%)`);
    this.info(`  depends-on: ${story.dependsOn.join(", ") || "-"}`);
    this.info(`  blocked-by: ${story.blockedBy.join(", ") || "-"}`);
    if (tasks.length > 0) {
      this.info("  tasks:");
      for (const t of tasks) this.info(`    [${t.done ? "x" : " "}] ${t.id} ${t.description}`);
    }
    return 0;
  }
}

/**
 * Resolve a dashboard story argument to matching stories. Accepts a bare local id (`US-1`, which may
 * match several features) or a feature-qualified id (`001:US-1`, `001/US-1`, `001 US-1`).
 */
function resolveStories(stories: StoryProgress[], arg: string): StoryProgress[] {
  const qualified = /^(\w+?)[\s:/-]+(US-?\d+)$/i.exec(arg.trim());
  if (qualified) {
    const feat = qualified[1] ?? "";
    const local = canonicalStoryId(qualified[2] ?? "");
    return stories.filter((s) => s.id === local && (s.featureRef === feat || s.feature === feat));
  }
  const local = canonicalStoryId(arg);
  return stories.filter((s) => s.id === local);
}

/** The checkout a feature was read from (017 FR-006): its worktree, else the primary checkout. */
function checkoutRoot(primary: string, f: FeatureSnapshot): string {
  return f.checkout?.root ?? primary;
}

function checkoutJson(c: Checkout | undefined): Omit<Checkout, "root"> {
  if (!c || c.kind === "main") return { kind: "main" };
  const { root: _root, ...rest } = c;
  return rest;
}

function tasksForStory(root: string, story: StoryProgress): TaskLine[] {
  const tasksPath = join(root, "specs", story.feature, "tasks.md");
  if (!existsSync(tasksPath)) return [];
  try {
    return readTasks(readFileSync(tasksPath, "utf8")).tasks.filter((t) => t.story === story.id);
  } catch {
    return []; // unreadable: already named by the caller (FR-014)
  }
}

/** The filtered feature for the feature view; keeps its panels when a status filter empties it. */
function featureInScope(features: FeatureSnapshot[], filters: Filters): FeatureSnapshot {
  const scoped = applyFilters(features, filters)[0];
  if (scoped) return scoped;
  const base = applyFilters(features, { feature: filters.feature })[0]!;
  return { ...base, stories: [], tasks: base.tasks ? [] : null };
}

/** The project config, or null when it is missing or invalid (the dashboard never requires one). */
function readConfig(root: string): AmbyConfig | null {
  try {
    return loadConfig(root);
  } catch {
    return null;
  }
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
}
