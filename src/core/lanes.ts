import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import type { TaskLine } from "./dashboard.js";
import { readsAmong, type SiblingRead } from "./sibling-reads.js";

/**
 * Lane analysis (feature 015) — decisions as pure functions over parsed `tasks.md`. No git, no
 * model tokens (FR-013); worktree side effects live in `cli/lane.ts`. Only the manifest helpers at
 * the bottom touch the filesystem.
 */

/** Normalize a declared path: `\` → `/`, collapse `//` and internal dot segments, drop leading `./` and trailing `/`, lower-case. */
export function normalizePath(raw: string): string {
  const path = posix.normalize(raw.trim().replaceAll("\\", "/")).replace(/\/+$/, "");
  return path === "." ? "" : path.toLowerCase();
}

/** Two normalized paths overlap when equal or one is a `/`-prefix of the other (FR-005). */
export function overlaps(a: string, b: string): boolean {
  return a === b || b.startsWith(`${a}/`) || a.startsWith(`${b}/`);
}

/** Lane `k` of phase `p` for feature `NNN-slug` → `NNN-slug.lane-p-k` (directory and branch). */
export function laneName(feature: string, phase: number, index: number): string {
  return `${feature}.lane-${phase}-${index}`;
}

const LANE_NAME = /^(\d{3}-[a-z0-9][a-z0-9-]*)\.lane-(\d+)-(\d+)$/;

/** Inverse of `laneName`; null when `name` is not a lane name. */
export function parseLaneName(name: string): { feature: string; phase: number; index: number } | null {
  const m = LANE_NAME.exec(name);
  if (!m) return null;
  return { feature: m[1] ?? "", phase: Number(m[2]), index: Number(m[3]) };
}

// ── Declarations & conflicts ────────────────────────────────────────────────────────────────────

export interface Declaration {
  feature: string;
  task: string;
  issue: "missing" | "glob";
}

export interface LaneConflict {
  feature: string;
  phase: number;
  /** The shortest overlapping path. */
  path: string;
  /** Sorted task ids (≥ 2, at least one `[P]`). */
  tasks: string[];
}

/** Open tasks that declare no usable path, or declare a glob (FR-002/015/016). A warning, never an error. */
export function declarations(feature: string, tasks: TaskLine[]): Declaration[] {
  return tasks
    .filter((t) => !t.done && t.pathIssue !== undefined)
    .map((t) => ({ feature, task: t.id, issue: t.pathIssue! }));
}

/** The shortest overlapping path between two tasks' declarations, or null when they are disjoint. */
function sharedPath(a: TaskLine, b: TaskLine): string | null {
  let best: string | null = null;
  for (const pa of a.paths) {
    for (const pb of b.paths) {
      if (!overlaps(pa, pb)) continue;
      const shorter = pa.length <= pb.length ? pa : pb;
      if (best === null || shorter.length < best.length || (shorter.length === best.length && shorter < best)) {
        best = shorter;
      }
    }
  }
  return best;
}

/**
 * Conflicts among open tasks of the same phase where at least one of the pair is `[P]`
 * (FR-004/005/006/015). Findings are grouped per overlapping path: a path claimed by N tasks is one
 * finding listing all N ids.
 */
export function laneConflicts(feature: string, tasks: TaskLine[]): LaneConflict[] {
  const byPhase = new Map<number, TaskLine[]>();
  for (const t of tasks) {
    if (t.done || t.paths.length === 0) continue;
    const list = byPhase.get(t.phase);
    if (list) list.push(t);
    else byPhase.set(t.phase, [t]);
  }
  const out: LaneConflict[] = [];
  for (const [phase, list] of [...byPhase].sort((x, y) => x[0] - y[0])) {
    const byPath = new Map<string, Set<string>>();
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]!;
        if (!a.parallel && !b.parallel) continue;
        const path = sharedPath(a, b);
        if (path === null) continue;
        const ids = byPath.get(path) ?? new Set<string>();
        ids.add(a.id).add(b.id);
        byPath.set(path, ids);
      }
    }
    for (const [path, ids] of [...byPath].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
      out.push({ feature, phase, path, tasks: [...ids].sort() });
    }
  }
  return out;
}

/** One-line human message for a conflict, ending with the fix. */
export function describeConflict(c: LaneConflict): string {
  return (
    `${c.feature} phase ${c.phase}: ${c.tasks.join(", ")} both touch \`${c.path}\` — ` +
    "sequence them (drop `[P]` or move one to a later phase)"
  );
}

// ── Lane planning ───────────────────────────────────────────────────────────────────────────────

export interface PlannedLane {
  name: string;
  index: number;
  tasks: { id: string; paths: string[] }[];
}

export interface LanePlan {
  feature: string;
  phase: number;
  status: "planned" | "complete" | "conflict" | "no-parallel";
  lanes: PlannedLane[];
  /** Open non-`[P]` task ids of the phase — they stay in the feature checkout. */
  stays: string[];
  conflicts: LaneConflict[];
}

/**
 * Deal a phase's open `[P]` tasks round-robin into `min(lanes, count)` lanes (FR-008/017). Refuses
 * (`conflict`) when the phase has path conflicts (FR-009). `phase` defaults to the first phase with
 * open `[P]` tasks; `lanes` defaults to 2.
 */
export function planLanes(
  feature: string,
  tasks: TaskLine[],
  opts: { phase?: number; lanes?: number } = {},
): LanePlan {
  const wanted = Math.max(1, Math.floor(opts.lanes ?? 2));
  const openParallel = tasks.filter((t) => !t.done && t.parallel);
  const anyParallel = tasks.filter((t) => t.parallel);

  let phase: number;
  if (opts.phase !== undefined) phase = opts.phase;
  else if (openParallel.length > 0) phase = Math.min(...openParallel.map((t) => t.phase));
  else phase = anyParallel.length > 0 ? Math.max(...anyParallel.map((t) => t.phase)) : 0;

  const base = { feature, phase, lanes: [] as PlannedLane[], stays: [] as string[], conflicts: [] as LaneConflict[] };
  const inPhase = tasks.filter((t) => t.phase === phase);
  const open = inPhase.filter((t) => !t.done && t.parallel);
  if (open.length === 0) {
    return { ...base, status: inPhase.some((t) => t.parallel) ? "complete" : "no-parallel" };
  }
  const conflicts = laneConflicts(feature, tasks).filter((c) => c.phase === phase);
  if (conflicts.length > 0) return { ...base, status: "conflict", conflicts };

  const n = Math.min(wanted, open.length);
  const lanes: PlannedLane[] = Array.from({ length: n }, (_, i) => ({
    name: laneName(feature, phase, i + 1),
    index: i + 1,
    tasks: [],
  }));
  open.forEach((t, i) => lanes[i % n]!.tasks.push({ id: t.id, paths: t.paths }));
  const stays = inPhase.filter((t) => !t.done && !t.parallel).map((t) => t.id);
  return { ...base, status: "planned", lanes, stays };
}

// ── Stages: every open task, in order (the 2.0 dogfood) ────────────────────────────────────────

/**
 * What runs next for a feature (`ambykit run`, `ambykit lane --next`). `planLanes` only lanes `[P]` tasks, so a run
 * built from it skipped every sequential task (the 2.0 dogfood: 037's Phase 1 and T010 never ran and Phase 2's lanes
 * started anyway). A stage is the next run of consecutive open tasks of the lowest phase that has open tasks, in
 * `tasks.md` order: consecutive non-`[P]` tasks form a `serial` stage (one lane, one worker, tasks in order);
 * consecutive `[P]` tasks form a `parallel` stage (round-robin into up to `lanes` lanes). The next stage is planned
 * only after the previous one merged, so it starts from the merged code. `done` = no open task is left.
 */
export interface StagePlan {
  feature: string;
  status: "planned" | "done" | "conflict";
  phase: number;
  kind: "serial" | "parallel";
  lanes: PlannedLane[];
  conflicts: LaneConflict[];
  /** Tasks held back from this parallel stage because they name a sibling's file (040); absent when none. */
  held?: HeldTask[];
}

/**
 * A `[P]` task held back from a parallel stage (feature 040): its description names a path another task of the stage
 * owns (039's `readsAmong`), so it runs in a later stage of the same phase, after the owner merged.
 */
export interface HeldTask {
  task: string;
  /** The tasks of the stage it waits for, in `tasks.md` order. */
  waitsFor: string[];
  /** The named paths those tasks own, normalized and sorted. */
  paths: string[];
}

export interface NextStageTasks {
  phase: number;
  kind: StagePlan["kind"];
  stage: TaskLine[];
  rest: TaskLine[];
  /** Present only when a task was held back (040:FR-005 keeps the no-pair object unchanged). */
  held?: HeldTask[];
}

/**
 * The reader → owner edges among a parallel stage that still order two tasks after cycles are broken (040:FR-001,
 * FR-004). Pairs come only from 039's `readsAmong` (040:FR-007). In each cycle the member listed first in `tasks.md`
 * loses its edges to the other members of the cycle, so it runs first; repeated until no cycle is left.
 */
function holdBackEdges(stage: TaskLine[]): SiblingRead[] {
  let edges = readsAmong(stage);
  if (edges.length === 0) return edges;
  const order = new Map(stage.map((t, i) => [t.id, i]));
  for (;;) {
    const out = new Map<string, string[]>();
    for (const e of edges) out.set(e.reader, [...(out.get(e.reader) ?? []), e.owner]);
    const reach = (from: string): Set<string> => {
      const seen = new Set<string>();
      const stack = [...(out.get(from) ?? [])];
      while (stack.length > 0) {
        const id = stack.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        stack.push(...(out.get(id) ?? []));
      }
      return seen;
    };
    const reaches = new Map(stage.map((t) => [t.id, reach(t.id)]));
    // members of a cycle: tasks that reach themselves; the first-listed member of each cycle (its strongly connected
    // component) keeps its place
    const drop = new Set<string>(); // "reader\0owner"
    for (const t of stage) {
      if (!reaches.get(t.id)!.has(t.id)) continue;
      const component = stage.filter((u) => u.id === t.id || (reaches.get(t.id)!.has(u.id) && reaches.get(u.id)!.has(t.id)));
      const leader = component.reduce((a, b) => (order.get(a.id)! <= order.get(b.id)! ? a : b));
      if (leader.id !== t.id) continue;
      for (const u of component) if (u.id !== t.id) drop.add(`${t.id}\0${u.id}`);
    }
    if (drop.size === 0) return edges;
    edges = edges.filter((e) => !drop.has(`${e.reader}\0${e.owner}`));
  }
}

/** The tasks of the next stage (see `StagePlan`), before any lane or conflict check; null when no open task is left. */
export function nextStageTasks(tasks: TaskLine[], done?: ReadonlySet<string>): NextStageTasks | null {
  const open = tasks.filter((t) => !t.done && !done?.has(t.id));
  if (open.length === 0) return null;
  const phase = Math.min(...open.map((t) => t.phase));
  const inPhase = open.filter((t) => t.phase === phase); // tasks.md order
  const kind: StagePlan["kind"] = inPhase[0]!.parallel ? "parallel" : "serial";
  const stage: TaskLine[] = [];
  for (const t of inPhase) {
    if (t.parallel !== (kind === "parallel")) break;
    stage.push(t);
  }
  const rest = inPhase.slice(stage.length);
  if (kind === "serial") return { phase, kind, stage, rest };
  // 040: a reader of a sibling's file waits for a later stage of the phase; a reader of a held task has an edge too
  const edges = holdBackEdges(stage);
  if (edges.length === 0) return { phase, kind, stage, rest };
  const order = new Map(stage.map((t, i) => [t.id, i]));
  const held: HeldTask[] = stage
    .filter((t) => edges.some((e) => e.reader === t.id))
    .map((t) => {
      const mine = edges.filter((e) => e.reader === t.id);
      return {
        task: t.id,
        waitsFor: [...new Set(mine.map((e) => e.owner))].sort((a, b) => order.get(a)! - order.get(b)!),
        paths: [...new Set(mine.flatMap((e) => e.paths))].sort(),
      };
    });
  const heldIds = new Set(held.map((h) => h.task));
  return {
    phase,
    kind,
    stage: stage.filter((t) => !heldIds.has(t.id)),
    rest: [...stage.filter((t) => heldIds.has(t.id)), ...rest],
    held,
  };
}

/**
 * Is a lane part of its phase's LAST stage (no open task of the phase remains after it)? Read from the lane's own
 * `tasks.md`: earlier stages are merged (ticked) there, the lane's own tasks are counted open again (its worker may have
 * ticked them), and the sibling lanes of a parallel stage are open there too (they tick in their own checkouts). Only
 * the last stage is judged against the phase's Verify line: an earlier one cannot pass a check that runs files a later
 * stage writes (the 2.0 dogfood: 037's T010 stage failed QA three rounds on T011/T012's missing tests). A lane that is
 * not a stage of the plan (a 1.6 lane of `[P]` tasks only) keeps the old rule: true.
 */
export function isLastStageOfPhase(tasks: TaskLine[], laneTaskIds: readonly string[], phase: number, done?: ReadonlySet<string>): boolean {
  const own = new Set(laneTaskIds);
  const reopened = tasks.map((t) => (own.has(t.id) ? { ...t, done: false } : t));
  const next = nextStageTasks(reopened, done ? new Set([...done].filter((id) => !own.has(id))) : undefined);
  if (!next || next.phase !== phase) return true;
  const stageIds = new Set(next.stage.map((t) => t.id));
  if (!laneTaskIds.every((id) => stageIds.has(id))) return true;
  return next.rest.length === 0;
}

export function planNextStage(
  feature: string,
  tasks: TaskLine[],
  opts: { lanes?: number; firstIndex?: number; done?: ReadonlySet<string> } = {},
): StagePlan {
  // `done`: tasks already merged by this run's lanes, counted done even if a hand-resolved merge lost their tick
  const none: StagePlan = { feature, status: "done", phase: 0, kind: "serial", lanes: [], conflicts: [] };
  const next = nextStageTasks(tasks, opts.done);
  if (!next) return none;
  const { phase, kind, stage, held } = next;
  const first = Math.max(1, Math.floor(opts.firstIndex ?? 1));
  const base = { feature, phase, kind, lanes: [] as PlannedLane[], conflicts: [] as LaneConflict[] };
  if (kind === "serial") {
    return { ...base, status: "planned", lanes: [{ name: laneName(feature, phase, first), index: first, tasks: stage.map((t) => ({ id: t.id, paths: t.paths })) }] };
  }
  const extra = held ? { held } : {};
  // the conflict report covers the whole parallel run, held tasks included (040 edge case: it is unchanged)
  const heldIds = new Set(held?.map((h) => h.task));
  const candidates = held ? [...stage, ...next.rest.filter((t) => heldIds.has(t.id))] : stage;
  const conflicts = laneConflicts(feature, candidates);
  if (conflicts.length > 0) return { ...base, status: "conflict", conflicts, ...extra };
  const n = Math.min(Math.max(1, Math.floor(opts.lanes ?? 2)), stage.length);
  const lanes: PlannedLane[] = Array.from({ length: n }, (_, i) => ({ name: laneName(feature, phase, first + i), index: first + i, tasks: [] }));
  stage.forEach((t, i) => lanes[i % n]!.tasks.push({ id: t.id, paths: t.paths }));
  return { ...base, status: "planned", lanes, ...extra };
}

// ── Check-off merge ─────────────────────────────────────────────────────────────────────────────

const CHECKBOX = /^(\s*-\s*)\[[ xX]\]/;
const stripBox = (line: string): string => line.replace(/\r$/, "").replace(CHECKBOX, "$1[ ]");
const isTicked = (line: string): boolean => /^\s*-\s*\[[xX]\]/.test(line);

/**
 * Resolve a `tasks.md` conflict that is only about check-offs (FR-019): returns `ours` with every
 * task ticked that either side ticked, preserving ours' line endings. Returns null when `ours` and
 * `theirs` differ in anything but checkbox state (the caller then aborts the merge). `base` is
 * accepted for the 3-way call shape; the union rule does not need it.
 */
export function mergeCheckoffs(_base: string, ours: string, theirs: string): string | null {
  const o = ours.split("\n");
  const t = theirs.split("\n");
  if (o.length !== t.length) return null;
  for (let i = 0; i < o.length; i++) {
    if (stripBox(o[i]!) !== stripBox(t[i]!)) return null;
  }
  return o
    .map((line, i) => (isTicked(t[i]!) && !isTicked(line) ? line.replace(CHECKBOX, "$1[x]") : line))
    .join("\n");
}

// ── Manifest ────────────────────────────────────────────────────────────────────────────────────

export interface LaneManifest {
  version: 1;
  feature: string;
  phase: number;
  lane: string;
  /** The feature branch the lane was created from. */
  base: string;
  /** Feature-branch commit the lane started at; a lane still at this commit has no work to merge. */
  baseHead?: string;
  tasks: { id: string; paths: string[] }[];
}

/** `<lane checkout>/.amby/lane/lane.json` — in a self-ignoring directory. */
export function manifestPath(laneRoot: string): string {
  return join(laneRoot, ".amby", "lane", "lane.json");
}

export function writeManifest(laneRoot: string, manifest: LaneManifest): void {
  const file = manifestPath(laneRoot);
  const dir = join(laneRoot, ".amby", "lane");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, ".gitignore"), "*\n", "utf8");
  writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n", "utf8");
}

/** Read a lane's manifest; null when absent or malformed. */
export function readManifest(laneRoot: string): LaneManifest | null {
  const file = manifestPath(laneRoot);
  if (!existsSync(file)) return null;
  try {
    const m = JSON.parse(readFileSync(file, "utf8")) as Partial<LaneManifest>;
    if (m.version !== 1 || !m.feature || !m.lane || !Array.isArray(m.tasks)) return null;
    return m as LaneManifest;
  } catch {
    return null;
  }
}

/** Manifest ids that are missing from the feature's current tasks, or whose paths changed (FR-020). */
export function manifestDrift(manifest: LaneManifest, current: TaskLine[]): string[] {
  const byId = new Map(current.map((t) => [t.id, t]));
  const key = (paths: string[]): string => [...paths].sort().join("|");
  return manifest.tasks
    .filter((m) => {
      const t = byId.get(m.id);
      return !t || key(t.paths) !== key(m.paths);
    })
    .map((m) => m.id);
}

/**
 * clean / dirty / merged for a lane (FR-010). `merged` needs the lane to have moved past where it
 * started — a fresh lane is trivially an ancestor of its feature branch but has nothing to merge.
 */
export function laneState(input: {
  dirty: boolean;
  tip: string;
  baseHead?: string;
  mergedIntoFeature: boolean;
}): "clean" | "dirty" | "merged" {
  if (input.dirty) return "dirty";
  if (input.mergedIntoFeature && input.baseHead !== undefined && input.tip !== input.baseHead) return "merged";
  return "clean";
}

/** Resolve `p-k`, `lane-p-k` or a full lane name against a feature's lane names; null when ambiguous/unknown. */
export function matchLane(feature: string, names: string[], arg: string): string | null {
  const wanted = arg.startsWith(`${feature}.`) ? arg : `${feature}.${arg.startsWith("lane-") ? arg : `lane-${arg}`}`;
  return names.includes(wanted) ? wanted : null;
}

/**
 * Feature progress with lane work folded in (decision D5): a task counts done when it is checked in
 * the feature's `tasks.md` or in the lane that owns it, so progress moves before lanes are merged.
 * Returns new task objects; the input is untouched.
 */
export function unionLaneDone(
  tasks: TaskLine[],
  lanes: { ids: string[]; tasks: TaskLine[] }[],
): TaskLine[] {
  const doneInLane = new Set<string>();
  for (const lane of lanes) {
    const owned = new Set(lane.ids);
    for (const t of lane.tasks) if (t.done && owned.has(t.id)) doneInLane.add(t.id);
  }
  return tasks.map((t) => (!t.done && doneInLane.has(t.id) ? { ...t, done: true } : t));
}
