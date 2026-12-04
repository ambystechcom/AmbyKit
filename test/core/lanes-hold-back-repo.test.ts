import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { TaskLine } from "../../src/core/dashboard.js";
import { laneConflicts, laneName, planNextStage, type PlannedLane, type StagePlan } from "../../src/core/lanes.js";
import { siblingReads } from "../../src/core/sibling-reads.js";
import { readTasks } from "../../src/core/spec-format/dispatch.js";

/**
 * 040:SC-002 — on every task list of this repository with no sibling-read pair (039's `siblingReads`), the stage plans
 * are byte-identical to the plans before the hold-back. "Before" is the pre-040 stage rule, copied here verbatim from
 * `src/core/lanes.ts` (commit 26d76b2) so the comparison does not go through the code under test. Every task is
 * reopened and the feature is walked stage by stage (each stage counted merged before the next is planned), so every
 * stage a run would plan is compared, not only the next one.
 */

const ROOT = join(import.meta.dirname, "..", "..");
const SPECS = join(ROOT, "specs");

/** The pre-040 `nextStageTasks`. */
function stageBefore(tasks: TaskLine[], done: ReadonlySet<string>) {
  const open = tasks.filter((t) => !t.done && !done.has(t.id));
  if (open.length === 0) return null;
  const phase = Math.min(...open.map((t) => t.phase));
  const inPhase = open.filter((t) => t.phase === phase);
  const kind: StagePlan["kind"] = inPhase[0]!.parallel ? "parallel" : "serial";
  const stage: TaskLine[] = [];
  for (const t of inPhase) {
    if (t.parallel !== (kind === "parallel")) break;
    stage.push(t);
  }
  return { phase, kind, stage, rest: inPhase.slice(stage.length) };
}

/** The pre-040 `planNextStage`. */
function planBefore(feature: string, tasks: TaskLine[], done: ReadonlySet<string>, lanes: number): StagePlan {
  const next = stageBefore(tasks, done);
  if (!next) return { feature, status: "done", phase: 0, kind: "serial", lanes: [], conflicts: [] };
  const { phase, kind, stage } = next;
  const base = { feature, phase, kind, lanes: [] as PlannedLane[], conflicts: [] as ReturnType<typeof laneConflicts> };
  if (kind === "serial") {
    return { ...base, status: "planned", lanes: [{ name: laneName(feature, phase, 1), index: 1, tasks: stage.map((t) => ({ id: t.id, paths: t.paths })) }] };
  }
  const conflicts = laneConflicts(feature, stage);
  if (conflicts.length > 0) return { ...base, status: "conflict", conflicts };
  const n = Math.min(lanes, stage.length);
  const out: PlannedLane[] = Array.from({ length: n }, (_, i) => ({ name: laneName(feature, phase, 1 + i), index: 1 + i, tasks: [] }));
  stage.forEach((t, i) => out[i % n]!.tasks.push({ id: t.id, paths: t.paths }));
  return { ...base, status: "planned", lanes: out };
}

function repoTaskLists(): { feature: string; tasks: TaskLine[] }[] {
  return readdirSync(SPECS, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(SPECS, d.name, "tasks.md")))
    .map((d) => d.name)
    .sort()
    .map((feature) => {
      const file = join(SPECS, feature, "tasks.md");
      const tasks = readTasks(readFileSync(file, "utf8"), { file }).tasks.map((t) => ({ ...t, done: false }));
      return { feature, tasks };
    });
}

describe("040 hold-back over this repository's task lists", () => {
  it("040:FR-005: every task list without a sibling-read pair plans byte-identical stages with and without the hold-back (SC-002)", () => {
    const lists = repoTaskLists();
    const withoutPair = lists.filter((l) => siblingReads(l.feature, l.tasks).length === 0);
    // the repository has task lists, and most of them have no pair: the check is not vacuous
    expect(withoutPair.length).toBeGreaterThan(10);

    let stages = 0;
    let parallelStages = 0;
    for (const { feature, tasks } of withoutPair) {
      for (const lanes of [1, 2, 3]) {
        const done = new Set<string>();
        for (;;) {
          const before = planBefore(feature, tasks, done, lanes);
          const now = planNextStage(feature, tasks, { lanes, done });
          expect(JSON.stringify(now), `${feature}, ${lanes} lane(s), after ${[...done].join(",") || "nothing"}`).toBe(
            JSON.stringify(before),
          );
          if (before.status === "done") break;
          stages++;
          if (before.kind === "parallel") parallelStages++;
          // count the stage merged (a conflicted stage too, so the walk reaches every later stage)
          for (const t of stageBefore(tasks, done)!.stage) done.add(t.id);
        }
      }
    }
    expect(stages).toBeGreaterThan(0);
    expect(parallelStages).toBeGreaterThan(0);
  });
});
