import { expect, it } from "vitest";
import { parseTasks } from "../../../src/core/dashboard.js";
import { convertTasks } from "../../../src/core/migrate/convert-tasks.js";
import { leaveDualTasks } from "../../../src/core/migrate/leave-dual.js";
import { tasksReadBack } from "../../../src/core/migrate/safety.js";
import { readTasks } from "../../../src/core/spec-format/dispatch.js";
import { setTaskFiles } from "../../../src/core/spec-format/write.js";

const task = (group: string) => "## Phase 1\r\n- [ ] [T001] Update (" + group + ") ⚠ BLOCKED: review\r\n";

it("020 recognizes a glob even alongside a non-path item in the last group", () => {
  const before = task("repo root, test/*");
  expect(parseTasks(before)[0]).toMatchObject({
    description: "Update (repo root, test/*)", paths: [], pathIssue: "glob", blocked: "review",
  });
  const after = convertTasks(before).text;
  expect(readTasks(after).tasks[0]).toMatchObject({ description: "Update", paths: [], pathIssue: "glob" });
  expect(after).toContain("repo root");
  expect(tasksReadBack(before, after)).toEqual([]);
});

it.each([
  ["src/cli/index.ts, src/cli/upgrade.ts removed", ["src/cli/index.ts"]],
  ["src/emitters/claude.ts, opencode.ts, copilot.ts as verified", ["src/emitters/claude.ts", "opencode.ts"]],
] as const)("030 ignores annotated legacy entries individually in %s", (group, paths) => {
  const t = parseTasks(task(group))[0]!;
  expect(t.paths).toEqual(paths);
  expect(t.pathIssue).toBeUndefined();
  expect(t.description).toBe("Update (" + group + ")");
});

it("B68 distinguishes legacy filename spaces from annotations and keeps YAML items verbatim apart from normalization", () => {
  expect(parseTasks(task("src/a b.ts, docs/Quick Start.md, src/q.ts removed"))[0]?.paths)
    .toEqual(["src/a b.ts", "docs/quick start.md"]);
  const files = ["Quick Start.md", "notes/Version 1, draft", "src/a.ts copy"];
  const yaml = "---\nformat: 2\n---\n## Phase 1\n- [ ] [T001] Write\n```yaml\nfiles: " + JSON.stringify(files) + "\n```\n";
  expect(readTasks(yaml).tasks[0]?.paths).toEqual(files.map((path) => path.toLowerCase()));
});

it.each([false, true])("030 preserves annotations outside YAML ownership through migration and cleanup (dual %s)", (dualWrite) => {
  const before = task("src/App.ts, src/old.ts removed");
  const converted = convertTasks(before, { dualWrite });
  expect(converted.status).toBe("converted");
  expect(converted.text).toContain('T001: ["src/App.ts"]');
  expect(tasksReadBack(before, converted.text)).toEqual([]);
  const cleanup = leaveDualTasks(converted.text);
  expect(cleanup.status).toBe(dualWrite ? "converted" : "unchanged");
  const after = cleanup.status === "converted" ? cleanup.text : converted.text;
  expect(after).toContain("src/old.ts removed");
  expect(after).not.toMatch(/(?<!\r)\n/);
  expect(readTasks(after).tasks[0]).toMatchObject({
    paths: ["src/app.ts"], description: "Update", blocked: "review",
  });
  expect(leaveDualTasks(after).status).toBe("unchanged");
});

it("B55 editing a mixed ownership group preserves its non-path instructions", () => {
  const before = task("src/old.ts, docs/config.md as verified");
  const edited = setTaskFiles(before, "T001", ["src/new.ts"]);
  expect(edited.ok).toBe(true);
  if (!edited.ok) throw Error(edited.error);
  expect(edited.text).toContain("docs/config.md as verified");
  expect(edited.text).not.toContain("src/old.ts");
  expect(parseTasks(edited.text)[0]).toMatchObject({ paths: ["src/new.ts"], blocked: "review" });
});
