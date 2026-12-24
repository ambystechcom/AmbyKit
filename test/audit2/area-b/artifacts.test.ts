import { writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readSpec, readTasks } from "../../../src/core/spec-format/dispatch.js";
import { applyEdit, setStoryStatus, setTaskFiles } from "../../../src/core/spec-format/write.js";
import { readFlowInput } from "../../../src/core/fleet/flow-input.js";
import { determinePhase } from "../../../src/core/fleet/run-flow.js";
import { leaveDualTasks } from "../../../src/core/migrate/leave-dual.js";
import { migrateProject } from "../../../src/core/migrate/run.js";
import { tickTask } from "../../../src/core/tasks-edit.js";
import { conflicts, ownershipOf } from "../../../src/core/fleet-plan/ownership.js";
import { project } from "./project.js";

const feature = "001-a";
const spec = "specs/001-a/spec.md";
const tasks = "specs/001-a/tasks.md";
const phase = "## Phase 1\n";
const v2 = "---\nformat: 2\n---\n";
const heading = "### US-1 - Demo\n";
const story = "---\nformat: 2\nstories:\n  - id: US-1\n    status: done\n---\n" + heading;
const block = (src: string) => "```yaml\n" + src + "\n```\n";

it.each(["passed", "unverified"])("B50 keeps a failed Verify whose reason ends in %s through migration", (word) => {
  const { root, write, read } = project();
  const why = "only unit tests " + word;
  const before = phase + "- [x] [T001] Test\n- **Verify:** run ✗ failed: " + why + "\n";
  write(tasks, before);
  expect(readTasks(before).phases[0]).toMatchObject({ result: "failed", why });
  expect(migrateProject(root).counts.converted).toBe(1);
  expect(readTasks(read(tasks)).phases[0]).toMatchObject({ result: "failed", why });
});

it("B51 rejects broken Verify data with a location and allows a phase without Verify", () => {
  const { root, write } = project();
  write(spec, "---\nformat: 2\nstatus: ready\n---\n" + heading);
  write("specs/001-a/plan.md", "# Plan");
  const checked = v2 + phase + "- [x] [T001] Done\n";
  write(tasks, checked + block("verify:\n  check: test\n  result: fail"));
  expect(determinePhase(readFlowInput(root, feature))).toMatchObject({
    kind: "unknown", message: expect.stringMatching(/tasks\.md:6.*result/),
  });
  write(tasks, checked);
  expect(determinePhase(readFlowInput(root, feature))).toMatchObject({ kind: "done" });
});

it.each([
  ["fenced example", story + "```md\n- **status:** done\n```\n"],
  ["repeated status", story + "- **status:** blocked\n- **status:** done\n"],
  ["annotated status", heading + "- **status:** blocked — awaiting legal approval\n"],
  ["mixed endings", story + "- **status:** done\r\n"],
])("B52 refuses a destructive migration of %s", (_, text) => {
  const { root, write, read } = project();
  write(spec, text);
  expect(migrateProject(root).records[0]).toMatchObject({ status: "skipped" });
  expect(read(spec)).toBe(text);
});

it("B53 keeps conflicting Verify reasons and removes matching duplicates", () => {
  const { root, write, read } = project();
  const text = v2 + phase + "- [ ] [T001] Test\n- **Verify:** run ✗ failed: new cause\n" +
    block("verify:\n  check: run\n  result: failed\n  why: old cause");
  write(tasks, text);
  expect(migrateProject(root).records[0]).toMatchObject({ status: "skipped", reason: expect.stringMatching(/disagree/) });
  expect(read(tasks)).toBe(text);
  expect(leaveDualTasks(text.replace("new cause", "old cause")).status).toBe("converted");
});

it("B54 edits only the status scalar and leaves comments, prose and examples intact", () => {
  const text = story.replace("done", "done # release only") + "For example, **status:** done is final.\n" +
    "~~~md\n- **status:** done\n~~~\n";
  expect(setStoryStatus(text, feature, "US-1", "blocked")).toMatchObject({ ok: true, text: text.replace("done", "blocked") });
});

it("B55 keeps parenthetical instructions when adding ownership before a marker", () => {
  const text = phase + "- [ ] [T001] Run checks (Windows only) ⚠ BLOCKED: hours\n- [ ] [T002] Keep (src/keep.ts)\n";
  expect(setTaskFiles(text, "T001", ["src/test.ts"])).toMatchObject({ ok: true, text: text.replace(" ⚠", " (src/test.ts) ⚠") });
});

it("B56 keeps v2 intent and errors on malformed headers, including files with no blocks", () => {
  const bad = "---\nformat: 2\ntitle: [\n---\n";
  const list = bad + phase + "- [ ] [T001] Test\n" + block("files:\n  T001: [src/a.ts]");
  for (const result of [readSpec(feature, bad + heading), readTasks(list), readTasks(bad + phase),
    readSpec(feature, "---\nformat: 2\nstories: {US-1: {status: done}}\n---\n" + heading)]) {
    expect(result.format).toBe(2);
    expect(result.issues).toContainEqual(expect.objectContaining({ severity: "error", line: expect.any(Number) }));
  }
  expect(setTaskFiles(list, "T001", ["src/b.ts"]).ok).toBe(false);
  expect(setStoryStatus(bad + heading, feature, "US-1", "done").ok).toBe(false);
});

it("B57 preserves a successful tick while migration stages its output", () => {
  const { root, write, read } = project();
  write(tasks, phase + "- [ ] [T001] Test (src/a.ts)\n");
  let ticked = false;
  const result = migrateProject(root, { ops: { write(tmp, text) {
    writeFileSync(tmp, text);
    ticked = tickTask(root, "001", "T001").ok;
  } } });
  expect(ticked).toBe(true);
  expect(read(tasks)).toContain("[x]");
  expect(result.counts.skipped).toBe(1);
});

it("B57 overlapping migrations stage independently and the older plan refuses", () => {
  const { root, write, read } = project();
  write(tasks, phase + "- [ ] [T001] Test (src/a.ts)\n");
  const temps: string[] = [];
  const outer = migrateProject(root, { dualWrite: true, ops: { write(tmp, text) {
    temps.push(tmp);
    writeFileSync(tmp, text);
    migrateProject(root, { ops: { write(path, next) { temps.push(path); writeFileSync(path, next); } } });
  } } });
  expect(new Set(temps).size).toBe(2);
  expect(outer.records[0]?.reason).toMatch(/edited|changed/);
  expect(read(tasks)).not.toContain("(src/a.ts)");
});

it("B58 refuses an edit if an editor saved while the replacement was planned", () => {
  const { read, write } = project();
  const original = heading + "- **status:** ready\n";
  const file = write(spec, original);
  const out = applyEdit(file, (before) => {
    write(spec, before + "KEEP THIS NOTE\n");
    return setStoryStatus(before, feature, "US-1", "done");
  });
  expect(out.ok).toBe(false);
  expect(read(spec)).toBe(original + "KEEP THIS NOTE\n");
});

it("B68 retains every structured path including a file with spaces", () => {
  const paths = ["src/a.ts", "docs/Quick Start.md"];
  const parse = (items: string[]) => readTasks(v2 + phase + "- [ ] [T001] Write\n" + block("files:\n  T001: " + JSON.stringify(items)));
  const result = parse(paths);
  expect(result.tasks[0]?.paths).toEqual(["src/a.ts", "docs/quick start.md"]);
  expect(result.tasks[0]?.pathIssue).toBeUndefined();
  expect(conflicts(ownershipOf(result), ownershipOf(parse(["docs/", "src/b.ts"])))).toBe(true);
});

it("B79 adds a new mapping without rewriting a different task's per-task block", () => {
  const first = v2 + phase + "- [ ] [T001] Add a\n" + block("files: [src/a.ts]");
  const res = setTaskFiles(first + "- [ ] [T002] Add b\n", "T002", ["src/b.ts"]);
  expect(res.ok).toBe(true);
  if (!res.ok) throw Error(res.error);
  expect(res.text).toContain(first);
  expect(readTasks(res.text).tasks.map((t) => t.paths)).toEqual([["src/a.ts"], ["src/b.ts"]]);
});

it("B80 cleans repeated task ids independently across phases", () => {
  const text = v2 + phase + "- [ ] [T001] Write (src/a.ts)\n" + block("files:\n  T001: [src/a.ts]") +
    "## Phase 2\n- [ ] [T001] Write (src/b.ts)\n" + block("files:\n  T001: [src/b.ts]");
  expect(leaveDualTasks(text)).toMatchObject({ status: "converted", removed: 2,
    text: text.replace(" (src/a.ts)", "").replace(" (src/b.ts)", "") });
});
