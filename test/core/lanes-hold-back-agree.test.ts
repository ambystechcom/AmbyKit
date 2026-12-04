import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nextStageTasks } from "../../src/core/lanes.js";
import { siblingReads } from "../../src/core/sibling-reads.js";
import type { TaskLine } from "../../src/core/dashboard.js";
import { readTasks } from "../../src/core/spec-format/dispatch.js";

/**
 * Agreement (feature 040, FR-007 / SC-003): `analyze` (039's `siblingReads`) and `lane --next` (040's hold-back in
 * `nextStageTasks`) agree on which pairs exist. For every pair 039 reports, the planner puts the two tasks in different
 * stages; every edge the planner holds back on is a pair 039 reports. Without a cycle the two sets are equal.
 */

const tasks = (md: string): TaskLine[] => readTasks(md).tasks;

interface Edge {
  reader: string;
  owner: string;
  paths: string[];
}

interface Run {
  /** Stage index (0-based) each task was planned in. */
  stageOf: Map<string, number>;
  /** Every reader → owner edge the planner held a task back on, over the whole run, with the held task's paths. */
  held: Edge[];
}

/** Plan stage after stage, as `ambykit run` does (each stage merges before the next is planned). */
function simulate(list: TaskLine[]): Run {
  const done = new Set<string>();
  const stageOf = new Map<string, number>();
  const held = new Map<string, Edge>();
  for (let i = 0; ; i++) {
    const next = nextStageTasks(list, done);
    if (!next) break;
    expect(next.stage.length).toBeGreaterThan(0);
    for (const h of next.held ?? []) {
      for (const owner of h.waitsFor) held.set(`${h.task}>${owner}`, { reader: h.task, owner, paths: h.paths });
    }
    for (const t of next.stage) {
      stageOf.set(t.id, i);
      done.add(t.id);
    }
  }
  return { stageOf, held: [...held.values()] };
}

const pairs = (feature: string, list: TaskLine[]): Edge[] =>
  siblingReads(feature, list).map((r) => ({ reader: r.reader, owner: r.owner, paths: r.paths }));
const key = (e: Edge) => `${e.reader}>${e.owner}`;
const keys = (edges: Edge[]) => edges.map(key).sort();

const PRE_FIX_038 = tasks(readFileSync(new URL("../fixtures/hold-back/038-pre-fix/tasks.md", import.meta.url), "utf8"));

/** Fixtures without a cycle: the held edges equal 039's pairs exactly. */
const ACYCLIC: Record<string, TaskLine[]> = {
  "038 pre-fix": PRE_FIX_038,
  pair: tasks(`# Tasks

## Phase 2 — US-1

- [ ] [T011] [P] [US1] CLI tests (test/cli/x.test.ts)
- [ ] [T012] [P] [US1] Docs page (docs/x.md)
- [ ] [T013] [P] [US1] Docs test: \`docs/x.md\` states the rule (test/docs-x.test.ts)
`),
  chain: tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/x.md)
- [ ] [T013] [P] Guide built from docs/x.md (docs/guide.md)
- [ ] [T014] [P] Test that docs/guide.md is linked (test/guide.test.ts)
`),
  "two owners, folder ownership, two phases": tasks(`# Tasks

## Phase 1

- [ ] [T001] [P] Fixtures (test/fixtures/demo/)
- [ ] [T002] [P] Config (src/core/config.ts)
- [ ] [T003] [P] Tests over test/fixtures/demo/a.md and src/core/config.ts (test/core/demo.test.ts)

## Phase 2

- [ ] [T010] Wire it (src/cli/demo.ts)
- [ ] [T011] [P] Docs (docs/demo.md)
- [ ] [T012] [P] Changelog (CHANGELOG.md)
- [ ] [T013] Gate naming docs/demo.md (specs/demo/tasks.md)
- [ ] [T014] [P] Docs test for \`docs/demo.md\` (test/docs-demo.test.ts)
- [ ] [T015] [P] Readme (README.md)
`),
};

describe("040 hold-back agrees with 039's sibling reads", () => {
  it("040:FR-007: on fixtures without a cycle, the held edges are exactly the pairs siblingReads reports, paths included", () => {
    for (const [name, list] of Object.entries(ACYCLIC)) {
      const expected = pairs("demo", list);
      expect(expected.length, name).toBeGreaterThan(0);
      const { held } = simulate(list);
      expect(keys(held), name).toEqual(keys(expected));
      // a held task's paths are the union of the paths of its pairs
      for (const h of held) {
        const mine = expected.filter((p) => p.reader === h.reader).flatMap((p) => p.paths);
        expect(h.paths, `${name} ${h.reader}`).toEqual([...new Set(mine)].sort());
      }
    }
  });

  it("040:FR-007: every pair siblingReads reports is ordered — the reader runs in a later stage than its owner", () => {
    for (const [name, list] of Object.entries(ACYCLIC)) {
      const { stageOf } = simulate(list);
      for (const p of pairs("demo", list)) {
        expect(stageOf.get(p.reader)!, `${name} ${key(p)}`).toBeGreaterThan(stageOf.get(p.owner)!);
      }
    }
  });

  it("040:FR-007: on 038's pre-fix list both sides find the one pair T013 → T012 on docs/cli-reference.md (SC-001, SC-003)", () => {
    const expected = [{ reader: "T013", owner: "T012", paths: ["docs/cli-reference.md"] }];
    expect(pairs("038-check-reports-decisions", PRE_FIX_038)).toEqual(expected);
    const run = simulate(PRE_FIX_038);
    expect(run.held).toEqual(expected);
    expect(run.stageOf.get("T013")!).toBe(run.stageOf.get("T012")! + 1);
  });

  it("040:FR-004: with a cycle, every pair still splits its tasks across stages and every held edge is a pair", () => {
    const fixtures: Record<string, { list: TaskLine[]; first: string }> = {
      "two-cycle": {
        first: "T020",
        list: tasks(`# Tasks

## Phase 3

- [ ] [T020] [P] Page A linking docs/b.md (docs/a.md)
- [ ] [T021] [P] Page B linking docs/a.md (docs/b.md)
`),
      },
      "three-cycle": {
        first: "T030",
        list: tasks(`# Tasks

## Phase 3

- [ ] [T030] [P] Page A linking docs/b.md (docs/a.md)
- [ ] [T031] [P] Page B linking docs/c.md (docs/b.md)
- [ ] [T032] [P] Page C linking docs/a.md (docs/c.md)
`),
      },
    };
    for (const [name, { list, first }] of Object.entries(fixtures)) {
      const expected = pairs("demo", list);
      const run = simulate(list);
      const pairKeys = new Set(keys(expected));
      for (const h of run.held) expect(pairKeys.has(key(h)), `${name} ${key(h)}`).toBe(true);
      for (const p of expected) expect(run.stageOf.get(p.reader), `${name} ${key(p)}`).not.toBe(run.stageOf.get(p.owner));
      // only the first-listed member's in-cycle edges are dropped; it runs first
      const dropped = expected.filter((p) => !run.held.some((h) => key(h) === key(p)));
      expect(dropped.every((p) => p.reader === first), name).toBe(true);
      expect(run.stageOf.get(first), name).toBe(0);
    }
  });

  it("040:FR-007: a list without a pair has no pair in siblingReads and no held task in any stage", () => {
    const plain = tasks(`# Tasks

## Phase 2

- [ ] [T010] Wire it (src/core/analyze.ts)
- [ ] [T011] [P] Unit tests for src/core/analyze.ts (test/core/a.test.ts)
- [ ] [T012] [P] CLI tests (test/cli/a.test.ts)
- [ ] [T013] Gate
`);
    expect(pairs("demo", plain)).toEqual([]);
    expect(simulate(plain).held).toEqual([]);
  });
});
