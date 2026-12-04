import type { TaskLine } from "./dashboard.js";
import { normalizePath } from "./lanes.js";

/**
 * Sibling reads (feature 039) — a `[P]` task whose description names a file another `[P]` task of the same parallel
 * stage writes. The two run at the same time in separate lanes, so the reader runs against a file that is not there
 * yet (the 2.0 dogfood: 038's T013 tested the docs T012 wrote). Pure functions over parsed `tasks.md`; no fs, no model
 * tokens. `readsAmong` is the shared rule (FR-008): `ambykit lane` (040) calls it on a candidate stage.
 */

export interface SiblingRead {
  feature: string;
  phase: number;
  /** The task whose description names the path. */
  reader: string;
  /** The task that owns (writes) the path. */
  owner: string;
  /** The named paths the owner owns, normalized and sorted. */
  paths: string[];
}

/** Characters that wrap a path in prose: quotes, backticks, brackets, and sentence punctuation. */
const WRAP_START = /^[`'"([{<*_]+/;
const WRAP_END = /[`'")\]}>*_,;:!?.]+$/;
/** A file extension at the end of a token: `.md`, `.ts`, `.json`… */
const EXTENSION = /\.[a-z0-9]{1,8}$/i;

/**
 * Tokens of a description that look like repo paths (FR-002, spec edge cases): they contain `/` or end in a file
 * extension. Backticks, quotes and surrounding punctuation are stripped, then the token is normalized like a declared
 * path (`normalizePath`), so `` `docs/X.md` ``, `docs/x.md.` and `./docs/x.md` are the same path. URLs are skipped.
 * Unique, in order of first mention.
 */
export function namedPaths(description: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of description.split(/[\s`,]+/)) {
    const token = raw.replace(WRAP_START, "").replace(WRAP_END, "");
    if (token.length === 0 || token.includes("://")) continue;
    if (!token.includes("/") && !EXTENSION.test(token)) continue;
    const path = normalizePath(token);
    if (path.length === 0 || seen.has(path)) continue;
    seen.add(path);
    out.push(path);
  }
  return out;
}

/** A task owns `path` when it is one of its declared paths or lies under one of its declared folders (FR-002). */
function owns(task: TaskLine, path: string): boolean {
  return task.paths.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * The (reader, owner) pairs among tasks that run at the same time (FR-001, FR-008): `reader`'s description names a
 * path `owner` owns. A path the reader owns itself is never a sibling read (FR-007); checked-off tasks are ignored.
 * One finding per pair, listing every path; in task order (reader, then owner). The caller decides which tasks run
 * together — `siblingReads` passes one parallel run at a time, 040 passes a candidate stage.
 */
export function readsAmong(tasks: readonly TaskLine[], feature = ""): SiblingRead[] {
  const open = tasks.filter((t) => !t.done);
  const out: SiblingRead[] = [];
  for (const reader of open) {
    const named = namedPaths(reader.description).filter((p) => !owns(reader, p));
    if (named.length === 0) continue;
    for (const owner of open) {
      if (owner.id === reader.id) continue;
      const paths = named.filter((p) => owns(owner, p)).sort();
      if (paths.length > 0) out.push({ feature, phase: reader.phase, reader: reader.id, owner: owner.id, paths });
    }
  }
  return out;
}

/**
 * The runs of tasks that execute together in parallel: per phase, the open tasks in `tasks.md` order, split into runs
 * of consecutive `[P]` tasks (an open non-`[P]` task ends a run — the grouping `nextStageTasks` uses for a parallel
 * stage). Runs of a single task are dropped: it has no sibling.
 */
export function parallelRuns(tasks: readonly TaskLine[]): TaskLine[][] {
  const byPhase = new Map<number, TaskLine[]>();
  for (const t of tasks) {
    if (t.done) continue;
    const list = byPhase.get(t.phase);
    if (list) list.push(t);
    else byPhase.set(t.phase, [t]);
  }
  const runs: TaskLine[][] = [];
  for (const [, list] of [...byPhase].sort((x, y) => x[0] - y[0])) {
    let run: TaskLine[] = [];
    for (const t of list) {
      if (t.parallel) {
        run.push(t);
        continue;
      }
      if (run.length > 1) runs.push(run);
      run = [];
    }
    if (run.length > 1) runs.push(run);
  }
  return runs;
}

/** Every sibling read of a feature (FR-001, FR-007): `readsAmong` over each parallel run of each phase. */
export function siblingReads(feature: string, tasks: readonly TaskLine[]): SiblingRead[] {
  return parallelRuns(tasks).flatMap((run) => readsAmong(run, feature));
}

/** One-line human message for a sibling read, ending with the fix (FR-003). */
export function describeSiblingRead(r: SiblingRead): string {
  const paths = r.paths.map((p) => `\`${p}\``).join(", ");
  return (
    `${r.feature} phase ${r.phase}: ${r.reader} names ${paths}, which ${r.owner} writes; both are [P] in the same ` +
    `stage — order ${r.reader} after ${r.owner} (drop its [P], or move it after a non-parallel task or to a later phase)`
  );
}
