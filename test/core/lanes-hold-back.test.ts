import { describe, expect, it } from "vitest";
import { isLastStageOfPhase, nextStageTasks, planNextStage } from "../../src/core/lanes.js";
import { readsAmong } from "../../src/core/sibling-reads.js";
import { readTasks } from "../../src/core/spec-format/dispatch.js";

/**
 * Hold-back (feature 040): a `[P]` task whose description names a file another task of the same parallel stage owns
 * (039's `readsAmong`) waits for a later stage of the phase, so its lane starts from the owner's merged code. The 2.0
 * dogfood: 038's T013 (a docs test) ran beside T012 (the docs) and failed on a file that was not there yet.
 */

const tasks = (md: string) => readTasks(md).tasks;
const tick = (list: ReturnType<typeof tasks>, ids: string[]) => list.map((t) => (ids.includes(t.id) ? { ...t, done: true } : t));
const ids = (list: { id: string }[]) => list.map((t) => t.id);
const planned = (s: ReturnType<typeof planNextStage>) => s.lanes.flatMap((l) => l.tasks.map((t) => t.id)).sort();
const F = "040-demo";

// US-1's phase: T013 names the file T012 owns
const PAIR = tasks(`# Tasks

## Phase 2 — US-1

- [ ] [T011] [P] [US1] CLI tests (test/cli/x.test.ts)
- [ ] [T012] [P] [US1] Docs page (docs/x.md)
- [ ] [T013] [P] [US1] Docs test: \`docs/x.md\` states the rule (test/docs-x.test.ts)
`);

describe("040 hold-back in nextStageTasks", () => {
  it("040:FR-001: a [P] task naming a sibling's file is left out of the stage, and the plan says who it waits for and the path", () => {
    const next = nextStageTasks(PAIR)!;
    expect(next.kind).toBe("parallel");
    expect(ids(next.stage)).toEqual(["T011", "T012"]);
    expect(ids(next.rest)).toEqual(["T013"]);
    expect(next.held).toEqual([{ task: "T013", waitsFor: ["T012"], paths: ["docs/x.md"] }]);

    const plan = planNextStage(F, PAIR);
    expect(plan.status).toBe("planned");
    expect(planned(plan)).toEqual(["T011", "T012"]);
    expect(plan.held).toEqual([{ task: "T013", waitsFor: ["T012"], paths: ["docs/x.md"] }]);
  });

  it("040:FR-002: once the owner's stage merged (checked off), the held task is planned in the next stage", () => {
    const after = tick(PAIR, ["T011", "T012"]);
    const next = nextStageTasks(after)!;
    expect(ids(next.stage)).toEqual(["T013"]);
    expect(next.rest).toEqual([]);
    expect("held" in next).toBe(false);
    const plan = planNextStage(F, after);
    expect(planned(plan)).toEqual(["T013"]);
    expect("held" in plan).toBe(false);
    // the same with the run's `done` set (a merge that lost a tick)
    expect(ids(nextStageTasks(PAIR, new Set(["T011", "T012"]))!.stage)).toEqual(["T013"]);
  });

  it("040:FR-002: a chain T014 → T013 → T012 runs as three stages in that order", () => {
    const chain = tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/x.md)
- [ ] [T013] [P] Guide built from docs/x.md (docs/guide.md)
- [ ] [T014] [P] Test that docs/guide.md is linked (test/guide.test.ts)
`);
    const first = nextStageTasks(chain)!;
    expect(ids(first.stage)).toEqual(["T012"]);
    expect(first.held).toEqual([
      { task: "T013", waitsFor: ["T012"], paths: ["docs/x.md"] },
      { task: "T014", waitsFor: ["T013"], paths: ["docs/guide.md"] },
    ]);
    const second = nextStageTasks(tick(chain, ["T012"]))!;
    expect(ids(second.stage)).toEqual(["T013"]);
    expect(second.held).toEqual([{ task: "T014", waitsFor: ["T013"], paths: ["docs/guide.md"] }]);
    const third = nextStageTasks(tick(chain, ["T012", "T013"]))!;
    expect(ids(third.stage)).toEqual(["T014"]);
    expect("held" in third).toBe(false);
  });

  it("040:FR-004: two tasks naming each other's file — the first-listed runs first, the other waits and the plan says so", () => {
    const cycle = tasks(`# Tasks

## Phase 3

- [ ] [T020] [P] Page A linking docs/b.md (docs/a.md)
- [ ] [T021] [P] Page B linking docs/a.md (docs/b.md)
`);
    const next = nextStageTasks(cycle)!;
    expect(ids(next.stage)).toEqual(["T020"]);
    expect(ids(next.rest)).toEqual(["T021"]);
    expect(next.held).toEqual([{ task: "T021", waitsFor: ["T020"], paths: ["docs/a.md"] }]);
    const after = nextStageTasks(tick(cycle, ["T020"]))!;
    expect(ids(after.stage)).toEqual(["T021"]);
    expect("held" in after).toBe(false);
  });

  it("040:FR-004: a cycle leader that also reads a task outside the cycle still waits for it", () => {
    const t = tasks(`# Tasks

## Phase 3

- [ ] [T020] [P] Page A linking docs/b.md and docs/c.md (docs/a.md)
- [ ] [T021] [P] Page B linking docs/a.md (docs/b.md)
- [ ] [T022] [P] Page C (docs/c.md)
`);
    const next = nextStageTasks(t)!;
    expect(ids(next.stage)).toEqual(["T022"]);
    expect(next.held).toEqual([
      { task: "T020", waitsFor: ["T022"], paths: ["docs/c.md"] },
      { task: "T021", waitsFor: ["T020"], paths: ["docs/a.md"] },
    ]);
    expect(ids(nextStageTasks(tick(t, ["T022"]))!.stage)).toEqual(["T020"]);
  });

  it("040:FR-005: a serial stage is unchanged even when one task names another's file", () => {
    const serial = tasks(`# Tasks

## Phase 1

- [ ] [T001] Config (src/core/config.ts)
- [ ] [T002] Tests for src/core/config.ts (test/core/config.test.ts)
`);
    const next = nextStageTasks(serial)!;
    expect(next).toEqual({ phase: 1, kind: "serial", stage: serial, rest: [] });
    expect("held" in next).toBe(false);
  });

  it("040:FR-005: a phase without a pair returns today's object, with no held key", () => {
    const plain = tasks(`# Tasks

## Phase 2

- [ ] [T010] Wire it (src/core/analyze.ts)
- [ ] [T011] [P] Unit tests (test/core/a.test.ts)
- [ ] [T012] [P] CLI tests (test/cli/a.test.ts)
- [ ] [T013] Gate
`);
    const serial = nextStageTasks(plain)!;
    expect(serial).toEqual({ phase: 2, kind: "serial", stage: [plain[0]], rest: plain.slice(1) });
    const parallel = nextStageTasks(tick(plain, ["T010"]))!;
    expect(parallel).toEqual({ phase: 2, kind: "parallel", stage: tick(plain, ["T010"]).slice(1, 3), rest: [tick(plain, ["T010"])[3]] });
    expect("held" in parallel).toBe(false);
    const plan = planNextStage(F, tick(plain, ["T010"]));
    expect(plan).toEqual({
      feature: F,
      status: "planned",
      phase: 2,
      kind: "parallel",
      conflicts: [],
      lanes: [
        { name: `${F}.lane-2-1`, index: 1, tasks: [{ id: "T011", paths: ["test/core/a.test.ts"] }] },
        { name: `${F}.lane-2-2`, index: 2, tasks: [{ id: "T012", paths: ["test/cli/a.test.ts"] }] },
      ],
    });
  });

  it("040:FR-007: held edges are exactly the pairs 039's readsAmong reports for the stage", () => {
    const next = nextStageTasks(PAIR)!;
    const pairs = readsAmong(PAIR).map((r) => ({ task: r.reader, waitsFor: [r.owner], paths: r.paths }));
    expect(next.held).toEqual(pairs);
  });

  it("040:FR-001: isLastStageOfPhase agrees with the planner — the owner's stage is not last while a reader is held", () => {
    // the owner's lane: T012 (and its sibling T011) are ticked in the lane's own checkout
    expect(isLastStageOfPhase(tick(PAIR, ["T012"]), ["T012"], 2)).toBe(false);
    expect(isLastStageOfPhase(PAIR, ["T011"], 2)).toBe(false);
    // the reader's lane, after the owner merged: its stage is the phase's last
    expect(isLastStageOfPhase(tick(PAIR, ["T011", "T012", "T013"]), ["T013"], 2)).toBe(true);
  });

  it("040:FR-001: a held task's shared-file conflict is still reported (the conflict report is unchanged)", () => {
    const t = tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/x.md, test/shared.ts)
- [ ] [T013] [P] Test docs/x.md (test/shared.ts)
`);
    const plan = planNextStage(F, t);
    expect(plan.status).toBe("conflict");
    expect(plan.conflicts).toEqual([{ feature: F, phase: 2, path: "test/shared.ts", tasks: ["T012", "T013"] }]);
  });
});
