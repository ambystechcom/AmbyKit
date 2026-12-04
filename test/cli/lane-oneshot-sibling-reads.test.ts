import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LaneCommand } from "../../src/cli/lane.js";
import { HAS_GIT } from "../helpers/git-repo.js";
import { laneProject } from "../helpers/lane-fixture.js";
import { runCommand } from "../helpers/run-command.js";
import { phase, tasksMd, type TaskDef } from "../helpers/tasks-fixture.js";

/**
 * One-shot `ambykit lane <feature>` (feature 040, US-2): a `[P]` task naming a file another `[P]` task of the phase owns
 * gets one warning line (both tasks, the path, a `--next` hint); the lanes are still prepared and the exit status is 0.
 * A phase without such a pair prints exactly what it printed before 040.
 */

const F = "038-check-reports-decisions";
const FIXTURE = fileURLToPath(new URL("../fixtures/hold-back/038-pre-fix/tasks.md", import.meta.url));
const lane = (cwd: string, positionals: string[], flags: Record<string, string | boolean> = {}) =>
  runCommand(new LaneCommand(), cwd, positionals, flags);

const WARNING =
  "Phase 1: T013 names `docs/cli-reference.md`, which T012 writes; they run in parallel lanes. " +
  `Use \`ambykit lane ${F} --next\` to run T013 after T012.`;

describe.skipIf(!HAS_GIT)("one-shot ambykit lane warns about a sibling read (feature 040)", () => {
  it("040:FR-006: names the pair, the path and --next in one warning line; lanes are created; exit 0", async () => {
    const p = laneProject(F, readFileSync(FIXTURE, "utf8"));
    const r = await lane(p.root, [F]);
    expect(r.code).toBe(0);
    const lines = (r.out + "\n" + r.err).split("\n").filter((l) => l.includes("--next"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(WARNING);
    expect(r.err).toContain(WARNING);
    expect(existsSync(join(p.root, ".worktrees", `${F}.lane-1-1`))).toBe(true);
    expect(existsSync(join(p.root, ".worktrees", `${F}.lane-1-2`))).toBe(true);
    const created = r.out.split("\n").filter((l) => l.includes("Created"));
    expect(created.join("\n")).toContain("T012");
    expect(created.join("\n")).toContain("T013");
  });

  it("040:FR-006: with --json, stdout stays valid JSON, the lanes are planned and the warning goes to stderr", async () => {
    const p = laneProject(F, readFileSync(FIXTURE, "utf8"));
    const r = await lane(p.root, [F], { json: true });
    expect(r.code).toBe(0);
    const j = JSON.parse(r.out);
    expect(j).toMatchObject({ action: "planned", phase: 1 });
    expect(j.lanes.map((l: { tasks: string[] }) => l.tasks)).toEqual([["T012"], ["T013"]]);
    expect(j).not.toHaveProperty("held");
    expect(r.err).toContain(WARNING);
  });

  it("040:FR-006: a phase without a pair prints exactly today's output and no warning", async () => {
    const FN = "015-parallel-lanes";
    const par = (n: number): TaskDef => ({ id: `T00${n}`, parallel: true, paths: [`src/f${n}.ts`] });
    const p = laneProject(FN, tasksMd([phase(1, [par(1), par(2), par(3)])]));
    const r = await lane(p.root, [FN]);
    expect(r.code).toBe(0);
    expect(r.err).toBe("");
    expect(r.out).not.toContain("--next");
    const lines = r.out.split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain(`Created .worktrees/${FN}.lane-1-1 — T001, T003`);
    expect(lines[1]).toContain(`Created .worktrees/${FN}.lane-1-2 — T002`);
    expect(lines[2]).toBe(
      `  Work each lane with /amby.implement inside its directory, then \`ambykit lane merge ${FN}\`.`,
    );
  });
});
