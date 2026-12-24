import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EditCommand } from "../../src/cli/edit.js";
import { MigrateCommand } from "../../src/cli/migrate.js";
import { readSpec, readTasks } from "../../src/core/spec-format/dispatch.js";
import { hashTree } from "../helpers/tree-hash.js";
import { runCommand } from "../helpers/run-command.js";

/**
 * Audit 2026-12-23: B16m / B30 (the feature selector is resolved before anything is written), B31 (migrate without
 * --dual-write leaves dual-write) and B31b (the writer keeps both copies of a dual-write file in step).
 */

const SPEC_V1 = "---\nfeature: 001-alpha\n---\n\n### US-1 - One  (priority: P1)\n\n- **status:** in-progress\n";
const TASKS_V1 = "## Phase 1 - Go\n\n- [ ] [T001] [US1] Write a (src/a.ts)\n- **Verify:** `npm test` — passed\n";
const OWN_1X = resolve(__dirname, "..", "fixtures", "own-specs-1x");

function project(): string {
  const root = mkdtempSync(join(tmpdir(), "ambykit-migsel-"));
  mkdirSync(join(root, ".amby"), { recursive: true });
  writeFileSync(join(root, ".amby", "config.json"), JSON.stringify({ version: "1.6.0", tools: ["codex"] }, null, 2) + "\n");
  return root;
}
function alpha(): string {
  const root = project();
  mkdirSync(join(root, "specs", "001-alpha"), { recursive: true });
  writeFileSync(join(root, "specs", "001-alpha", "spec.md"), SPEC_V1);
  writeFileSync(join(root, "specs", "001-alpha", "tasks.md"), TASKS_V1);
  return root;
}
function two008(): string {
  const root = project();
  for (const name of ["008-brownfield-support", "008-codex-integration"]) cpSync(join(OWN_1X, name), join(root, "specs", name), { recursive: true });
  return root;
}
const migrate = (root: string, args: string[] = [], flags: Record<string, string | boolean> = {}) => runCommand(new MigrateCommand(), root, args, flags);
const edit = (root: string, args: string[], flags: Record<string, string | boolean> = {}) => runCommand(new EditCommand(), root, args, flags);
const spec = (root: string): string => readFileSync(join(root, "specs", "001-alpha", "spec.md"), "utf8");
const tasks = (root: string): string => readFileSync(join(root, "specs", "001-alpha", "tasks.md"), "utf8");

describe("migrate resolves the feature selector first (audit B16m, B30)", () => {
  it("B16m: a number two features share is refused, both full names are listed, and nothing changes", async () => {
    const root = two008();
    const before = hashTree(root);
    const r = await migrate(root, ["008"]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("008-brownfield-support");
    expect(r.err).toContain("008-codex-integration");
    expect(hashTree(root)).toBe(before);
  });

  it("B16m control (C06): the full directory name migrates only that feature's two files", async () => {
    const root = two008();
    const other = hashTree(join(root, "specs", "008-codex-integration"));
    const r = await migrate(root, ["008-brownfield-support"]);
    expect(r.code).toBe(0);
    expect(readFileSync(join(root, "specs", "008-brownfield-support", "spec.md"), "utf8")).toMatch(/^---\r?\nformat: 2/);
    expect(hashTree(join(root, "specs", "008-codex-integration"))).toBe(other);
  });

  it("B16m: --dry-run with an ambiguous number is refused too", async () => {
    const root = two008();
    expect((await migrate(root, ["008"], { "dry-run": true })).code).toBe(1);
  });

  it("B30: an unknown feature fails and leaves the whole project, config included, unchanged", async () => {
    const root = alpha();
    const before = hashTree(root);
    const r = await migrate(root, ["999"]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/No feature matches "999"/);
    expect(hashTree(root)).toBe(before);
  });
});

describe("leaving dual-write (audit B31)", () => {
  it("B31: migrate without --dual-write removes the 1.x copies and keeps the v2 data", async () => {
    const root = alpha();
    expect((await migrate(root, [], { "dual-write": true })).code).toBe(0);
    const v2Spec = readSpec("001-alpha", spec(root)).stories;
    const v2Tasks = readTasks(tasks(root));
    expect(spec(root)).toContain("**status:**");
    const r = await migrate(root);
    expect(r.code).toBe(0);
    expect(spec(root)).not.toContain("**status:**");
    expect(spec(root)).not.toContain("(priority: P1)");
    expect(tasks(root)).not.toContain("**Verify:**");
    expect(tasks(root)).not.toContain("(src/a.ts)");
    expect(spec(root)).toMatch(/format: 2/);
    expect(readSpec("001-alpha", spec(root)).stories).toEqual(v2Spec);
    const after = readTasks(tasks(root));
    expect(after.tasks).toEqual(v2Tasks.tasks);
    expect(after.phases).toEqual(v2Tasks.phases);
    // and a third run is a no-op
    const before = hashTree(root);
    expect((await migrate(root)).code).toBe(0);
    expect(hashTree(root)).toBe(before);
  });

  it("B31: copies that disagree are left untouched and reported with the fix", async () => {
    const root = alpha();
    expect((await migrate(root, [], { "dual-write": true })).code).toBe(0);
    writeFileSync(join(root, "specs", "001-alpha", "spec.md"), spec(root).replace("- **status:** in-progress", "- **status:** blocked"));
    const before = spec(root);
    const r = await migrate(root);
    expect(r.code).toBe(0);
    expect(r.out + r.err).toMatch(/disagree/);
    expect(r.out + r.err).toMatch(/make the 1\.x lines match the v2 data/);
    expect(spec(root)).toBe(before); // migrate works per file: the agreeing tasks.md may leave dual-write, this one may not
  });

  it("B31: migrate --dual-write again leaves a dual-write file as it is", async () => {
    const root = alpha();
    expect((await migrate(root, [], { "dual-write": true })).code).toBe(0);
    const before = hashTree(root);
    expect((await migrate(root, [], { "dual-write": true })).code).toBe(0);
    expect(hashTree(root)).toBe(before);
  });
});

describe("editing a dual-write file keeps both copies in step (audit B31b)", () => {
  it("B31b: edit status updates the frontmatter and the 1.x bullet together", async () => {
    const root = alpha();
    expect((await migrate(root, [], { "dual-write": true })).code).toBe(0);
    const r = await edit(root, ["status", "001", "US-1", "done"]);
    expect(r.code).toBe(0);
    expect(spec(root)).toMatch(/status: done/);
    expect(spec(root)).toContain("- **status:** done");
    expect(spec(root)).not.toContain("in-progress");
    expect(readSpec("001-alpha", spec(root)).issues.filter((i) => i.kind === "v1-data-disagrees")).toEqual([]);
  });

  it("B31b: edit verify updates the block and the 1.x Verify line together", async () => {
    const root = alpha();
    expect((await migrate(root, [], { "dual-write": true })).code).toBe(0);
    expect((await edit(root, ["verify", "001", "1"], { result: "failed", why: "review" })).code).toBe(0);
    expect(tasks(root)).toMatch(/result: failed/);
    expect(tasks(root)).toMatch(/\*\*Verify:\*\* .*✗ failed: review/);
    expect(readTasks(tasks(root)).issues.filter((i) => i.kind === "verify-line-disagrees")).toEqual([]);
  });

  it("B31b: edit files updates the block and the trailing group together", async () => {
    const root = alpha();
    expect((await migrate(root, [], { "dual-write": true })).code).toBe(0);
    expect((await edit(root, ["files", "001", "T001", "src/b.ts"])).code).toBe(0);
    expect(tasks(root)).toContain('T001: ["src/b.ts"]');
    expect(tasks(root)).toContain("Write a (src/b.ts)");
    expect(readTasks(tasks(root)).issues.filter((i) => i.kind === "trailing-group-disagrees")).toEqual([]);
  });

  it("B31b: after a dual-write edit, leaving dual-write still succeeds", async () => {
    const root = alpha();
    expect((await migrate(root, [], { "dual-write": true })).code).toBe(0);
    expect((await edit(root, ["status", "001", "US-1", "done"])).code).toBe(0);
    expect((await migrate(root)).code).toBe(0);
    expect(spec(root)).not.toContain("**status:**");
    expect(readSpec("001-alpha", spec(root)).stories[0]?.status).toBe("done");
  });

  it("B31b: plain v2 files are edited exactly as before (no 1.x lines are added)", async () => {
    const root = alpha();
    expect((await migrate(root)).code).toBe(0);
    expect((await edit(root, ["status", "001", "US-1", "done"])).code).toBe(0);
    expect(spec(root)).not.toContain("**status:**");
  });

  it("B31b / C-6: in a plain v2 file a trailing parenthetical that differs from the block is prose: edit and migrate keep it", async () => {
    const root = alpha();
    expect((await migrate(root)).code).toBe(0);
    const file = join(root, "specs", "001-alpha", "tasks.md");
    writeFileSync(file, tasks(root).replace("Write a", "Write a (see docs/guide.md)"));
    expect((await edit(root, ["files", "001", "T001", "src/c.ts"])).code).toBe(0);
    expect(tasks(root)).toContain("Write a (see docs/guide.md)");
    expect(tasks(root)).toContain('T001: ["src/c.ts"]');
    const before = tasks(root);
    expect((await migrate(root)).code).toBe(0);
    expect(tasks(root)).toBe(before);
  });
});
