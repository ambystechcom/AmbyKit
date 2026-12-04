import { describe, expect, it } from "vitest";
import { LaneCommand } from "../../src/cli/lane.js";
import { laneProject, type LaneProject } from "../helpers/lane-fixture.js";
import { harness, readLaneFile, script, type Harness } from "../helpers/run-fakes.js";
import { runCommand } from "../helpers/run-command.js";
import { phase, tasksMd } from "../helpers/tasks-fixture.js";
import { HAS_GIT } from "../helpers/git-repo.js";

/**
 * Feature 040 through `ambykit run`: a `[P]` task that names a file a sibling owns (the 2.0 dogfood, 038's T013 and
 * T012) runs in a later stage of the phase, so its lane starts from the owner's merged code.
 */

const F = "040-hold-back-run";

async function project(): Promise<LaneProject> {
  const p = laneProject(
    F,
    tasksMd(
      [
        phase(2, [
          { id: "T011", story: 1, parallel: true, paths: ["test/cli/x.test.ts"] },
          { id: "T012", story: 1, parallel: true, description: "Docs page", paths: ["docs/x.md"] },
          { id: "T013", story: 1, parallel: true, description: "Docs test: `docs/x.md` states the rule", paths: ["test/docs-x.test.ts"] },
        ]),
      ],
      { feature: F },
    ),
  );
  const first = await runCommand(new LaneCommand(), p.root, [F], { next: true });
  if (first.code !== 0) throw new Error(first.err);
  return p;
}

async function runToEnd(h: Harness, max = 40): Promise<unknown> {
  let out: unknown = null;
  for (let i = 0; i < max && out === null; i++) out = await h.step();
  return out;
}

describe.skipIf(!HAS_GIT)("040 hold-back through ambykit run", () => {
  it("040:FR-002: ambykit run builds a reader and its owner in two stages; the reader's lane starts only after the owner's lane merged", async () => {
    const p = await project();
    const h = harness(p, { assistants: ["claude"], stages: true, unattended: true });
    const started: { tasks: string; mergedBefore: string[] }[] = [];
    const merged = (): string[] =>
      h.s.lanes.filter((l) => readLaneFile(p.root, h.run, l.file.lane)?.status === "merged").map((l) => l.file.lane);
    script(h, p, (_cwd, prompt) => {
      const ids = /check each off in tasks\.md: ([T0-9, ]+)\./.exec(prompt)?.[1];
      if (ids) started.push({ tasks: ids, mergedBefore: merged() });
      return { work: true };
    });
    expect(await runToEnd(h)).toMatchObject({ kind: "done" });
    // stage 1: T011 and T012 in parallel lanes; T013 is held back and runs alone in stage 2
    expect(started.map((s) => s.tasks)).toEqual(["T011", "T012", "T013"]);
    expect(h.s.lanes.map((l) => l.file.lane)).toEqual(["lane-2-1", "lane-2-2", "lane-2-3"]);
    // lane-2-2 is T012's (the owner's) lane: it merged before T013's lane started
    expect(started[2]!.mergedBefore).toEqual(expect.arrayContaining(["lane-2-1", "lane-2-2"]));
    // nothing of the owner's stage had merged when its lanes started
    expect(started[0]!.mergedBefore).toEqual([]);
    expect(started[1]!.mergedBefore).toEqual([]);
    for (const lane of ["lane-2-1", "lane-2-2", "lane-2-3"]) expect(readLaneFile(p.root, h.run, lane)?.status).toBe("merged");
  });
});
