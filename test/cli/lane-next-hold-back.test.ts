import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LaneCommand } from "../../src/cli/lane.js";
import { HAS_GIT } from "../helpers/git-repo.js";
import { laneProject } from "../helpers/lane-fixture.js";
import { runCommand } from "../helpers/run-command.js";

/**
 * Hold-back through the CLI (feature 040, SC-001): on 038's task list as the 2.0 dogfood ran it, `ambykit lane --next`
 * keeps T013 (a docs test naming `docs/cli-reference.md`) out of T012's stage, says why, and plans it once T012 is
 * checked off on the feature branch.
 */

const F = "038-check-reports-decisions";
const FIXTURE = fileURLToPath(new URL("../fixtures/hold-back/038-pre-fix/tasks.md", import.meta.url));
const lane = (cwd: string, positionals: string[], flags: Record<string, string | boolean> = {}) =>
  runCommand(new LaneCommand(), cwd, positionals, flags);
const next = async (root: string, flags: Record<string, string | boolean> = {}) =>
  lane(root, [F], { next: true, "dry-run": true, ...flags });

/** Check off tasks in the feature checkout's tasks.md, as a merged stage does. */
function tick(featureRoot: string, ids: string[]): void {
  const file = join(featureRoot, "specs", F, "tasks.md");
  let text = readFileSync(file, "utf8");
  for (const id of ids) text = text.replace(`- [ ] [${id}]`, `- [x] [${id}]`);
  writeFileSync(file, text);
}

const laneTasks = (j: { lanes: { tasks: string[] }[] }) => j.lanes.map((l) => l.tasks);

describe.skipIf(!HAS_GIT)("ambykit lane --next holds back a sibling reader (feature 040)", () => {
  it("040:FR-001: on 038's pre-fix list, the parallel stage plans T012 and leaves T013 out (SC-001)", async () => {
    const p = laneProject(F, readFileSync(FIXTURE, "utf8"));
    const first = JSON.parse((await next(p.root, { json: true })).out);
    expect(first).toMatchObject({ action: "planned", phase: 1, kind: "serial" });
    expect(laneTasks(first)).toEqual([["T010", "T011"]]);
    expect(first).not.toHaveProperty("held");

    tick(p.featureRoot, ["T010", "T011"]);
    const r = await next(p.root, { json: true });
    expect(r.code).toBe(0);
    const j = JSON.parse(r.out);
    expect(j).toMatchObject({ action: "planned", phase: 1 });
    expect(laneTasks(j).flat()).toEqual(["T012"]);
  });

  it("040:FR-003: --json lists the held task, the task it waits for and the path", async () => {
    const p = laneProject(F, readFileSync(FIXTURE, "utf8"));
    tick(p.featureRoot, ["T010", "T011"]);
    const j = JSON.parse((await next(p.root, { json: true })).out);
    expect(j.held).toEqual([{ task: "T013", waitsFor: ["T012"], paths: ["docs/cli-reference.md"] }]);
  });

  it("040:FR-003: the text output names T013, T012 and the path", async () => {
    const p = laneProject(F, readFileSync(FIXTURE, "utf8"));
    tick(p.featureRoot, ["T010", "T011"]);
    const r = await next(p.root);
    expect(r.code).toBe(0);
    expect(r.out).toContain("T013 waits for T012 (it names `docs/cli-reference.md`); it runs in a later stage.");
    const created = r.out.split("\n").filter((l) => l.includes("Would create"));
    expect(created).toHaveLength(1);
    expect(created[0]).toContain("T012");
    expect(created[0]).not.toContain("T013");
  });

  it("040:FR-002: once T012 is checked off, the next stage plans T013 with nothing held", async () => {
    const p = laneProject(F, readFileSync(FIXTURE, "utf8"));
    tick(p.featureRoot, ["T010", "T011", "T012"]);
    const r = await next(p.root, { json: true });
    expect(r.code).toBe(0);
    const j = JSON.parse(r.out);
    expect(j).toMatchObject({ action: "planned", phase: 1 });
    expect(laneTasks(j).flat()).toEqual(["T013"]);
    expect(j).not.toHaveProperty("held");

    const text = await next(p.root);
    expect(text.out).not.toContain("waits for");
  });
});
