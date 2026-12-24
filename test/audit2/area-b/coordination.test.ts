import { existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { EditCommand } from "../../../src/cli/edit.js";
import { FleetCommand } from "../../../src/cli/fleet.js";
import { readMarkers } from "../../../src/core/activity.js";
import { createRun, readRun } from "../../../src/core/fleet/runs.js";
import { laneStatus } from "../../../src/core/fleet/lane-status.js";
import { withLock, writeFileAtomic } from "../../../src/core/fleet/lock.js";
import { convertSpec } from "../../../src/core/migrate/convert-spec.js";
import { migrateProject } from "../../../src/core/migrate/run.js";
import { safeDestination } from "../../../src/core/path-guard.js";
import { readSpec, readTasks } from "../../../src/core/spec-format/dispatch.js";
import { setTaskFiles } from "../../../src/core/spec-format/write.js";
import { runCommand } from "../../helpers/run-command.js";
import { project } from "./project.js";

const feature = "001-a";
const spec = "### US-1 - Demo\n- **status:** ready\n";
const tasks = "## Phase 1\n- [ ] [T001] Work (src/a.ts)\n";
const abandoned = JSON.stringify({ pid: 2_147_483_647, at: new Date(0).toISOString() });

it("A08 B60 the CLI rejects ambiguous numbers without editing either candidate", async () => {
  const { root, read, write } = project();
  write(".amby/config.json", "{}");
  for (const dir of ["008-alpha", "008-beta"]) write("specs/" + dir + "/spec.md", spec);
  const edit = (ref: string) => runCommand(new EditCommand(), root, ["status", ref, "US-1", "done"]);
  expect(await edit("008")).toMatchObject({ code: 1, err: expect.stringMatching(/008-alpha.*008-beta/) });
  expect(read("specs/008-alpha/spec.md")).toBe(spec);
  expect(read("specs/008-beta/spec.md")).toBe(spec);
  expect((await edit("008-beta")).code).toBe(0);
  expect(read("specs/008-beta/spec.md")).toBe(spec.replace("ready", "done"));
});

it("A11 B63 fleet start previews and allocates the same fresh ID without old directives", async () => {
  const { root, write, read } = project();
  write("specs/001-a/spec.md", "---\nstatus: ready\n---\n" + spec);
  write("specs/001-a/plan.md", "# Plan");
  write("specs/001-a/tasks.md", tasks);
  write(".amby/fleet/001-a.1/run.json", "{");
  write(".amby/fleet/001-a.1/directives/lane-1-1.json", JSON.stringify({ action: "stop", at: new Date().toISOString() }));
  const start = (dry: boolean) => runCommand(new FleetCommand(), root, ["start", "001"], { "dry-run": dry });
  expect(await start(true)).toMatchObject({ code: 0, out: expect.stringContaining("001-a.2") });
  expect(readRun(root, "001-a.2")).toBeNull();
  expect((await start(false)).code).toBe(0);
  expect(readRun(root, "001-a.2")?.run).toBe("001-a.2");
  expect(existsSync(join(root, ".amby/fleet/001-a.2/directives/lane-1-1.json"))).toBe(false);
  expect(read(".amby/fleet/001-a.1/run.json")).toBe("{");
});

it("B52 a direct conversion also preserves an annotated legacy status", () => {
  const text = spec.replace("ready", "blocked — waiting for approval");
  expect(convertSpec(text, feature).text).toBe(text);
  expect(readSpec(feature, text).stories[0]?.status).toBe("blocked");
});

it("B57 migration observes the same lock as task edits", () => {
  const { root, read, write } = project();
  write("specs/001-a/tasks.md", tasks);
  const result = withLock(root, "tasks-001-a", () => migrateProject(root));
  expect(result).toMatchObject({ ok: true, value: { records: [{ status: "skipped", reason: expect.stringMatching(/busy/) }] } });
  expect(read("specs/001-a/tasks.md")).toBe(tasks);
});

it("B58 a partial staging failure leaves the live document whole and cleans the private temp", () => {
  const { read, write } = project();
  const file = write("specs/001-a/spec.md", spec);
  let staged = "";
  expect(() => writeFileAtomic(file, "new", { expected: spec, write(path) {
    staged = path;
    writeFileSync(path, "partial");
    throw new Error("out of space");
  } })).toThrow("out of space");
  expect(staged).not.toBe("");
  expect(existsSync(staged)).toBe(false);
  expect(read("specs/001-a/spec.md")).toBe(spec);
});

it("B59 migration also refuses a config saved during staging", () => {
  const { root, read, write } = project();
  const config = ".amby/config.json";
  const saved = '{"schemaVersion":3,"tools":["claude"]}';
  write(config, '{"tools":["codex"]}');
  const result = migrateProject(root, { ops: { write(tmp, text) {
    writeFileSync(tmp, text);
    write(config, saved);
  } } });
  expect(result.config.written).toBe(false);
  expect(read(config)).toBe(saved);
});

it("B62 can resume an interrupted takeover of an abandoned lock", () => {
  const { root, write } = project();
  write(".amby/locks/owner.lock", abandoned);
  write(".amby/locks/owner.lock.recover", abandoned);
  expect(withLock(root, "owner", () => 1, { waitMs: 0 })).toEqual({ ok: true, value: 1 });
});

it("B65 an unscoped legacy report cannot be attributed after a damaged earlier run", () => {
  const { root, write } = project();
  write(".amby/fleet/001-a.1/run.json", "{");
  const lane = "001-a.lane-1-1";
  const run = createRun(root, feature, { lanes: [{ lane, assistant: "codex", tasks: ["T001"] }] });
  if (!run.ok) throw Error(run.warning);
  write(".amby/activity/001-a.codex~lane-1-1.json", JSON.stringify({
    agent: "codex", phase: "implement", lane, state: "done", at: new Date().toISOString(),
  }));
  expect(readMarkers(root)).toHaveLength(1);
  expect(laneStatus(root, { feature, lane, run: run.run.run })).toMatchObject({ state: "unreported" });
});

it("B79 an existing multiline per-task block belongs to that task alone", () => {
  const first = "---\nformat: 2\n---\n## Phase 1\n- [ ] [T001] Add a\n```yaml\nfiles:\n  - src/a.ts\n```\n";
  const result = setTaskFiles(first + "- [ ] [T002] Add b\n", "T002", ["src/b.ts"]);
  if (!result.ok) throw Error(result.error);
  expect(result.text).toContain(first);
  expect(readTasks(result.text).tasks.map((t) => t.paths)).toEqual([["src/a.ts"], ["src/b.ts"]]);
});

it("C02 C12 rechecks existing components including a junction at the leaf for either authorized base", () => {
  const { root } = project();
  const sibling = join(root, "outside");
  mkdirSync(sibling);
  for (const scope of ["project", "home"]) {
    const base = join(root, scope);
    mkdirSync(base);
    expect(safeDestination(base, "./ok.txt")).toBe(join(base, "ok.txt"));
    symlinkSync(sibling, join(base, "link"), "junction");
    expect(() => safeDestination(base, "link")).toThrow(/link|junction/);
    expect(() => safeDestination(base, "link/child")).toThrow(/link|junction/);
    expect(() => safeDestination(base, "../sibling")).toThrow(/outside/);
  }
});
