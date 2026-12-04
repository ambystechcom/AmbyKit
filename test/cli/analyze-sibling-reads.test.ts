import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AnalyzeCommand } from "../../src/cli/analyze.js";

/**
 * Feature 039, US-1 through `ambykit analyze`: a `[P]` task naming a file a sibling `[P]` task of the same stage writes
 * is reported as a warning (text and `--json`), and never changes the exit status.
 */

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "sibling-reads");

/** A temp project with one feature whose tasks.md is `tasks` (1.x format unless the text says otherwise). */
function project(tasks: string): string {
  const root = mkdtempSync(join(tmpdir(), "ambykit-sibling-reads-"));
  mkdirSync(join(root, ".amby"), { recursive: true });
  writeFileSync(join(root, ".amby", "config.json"), JSON.stringify({ version: "0.0.0", tools: [] }));
  const dir = join(root, "specs", "001-demo");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "spec.md"), "---\nfeature: 001-demo\n---\n# Demo\n\n### US-1 — One  (priority: P1)\n\n- **status:** draft\n");
  writeFileSync(join(dir, "tasks.md"), tasks);
  return root;
}

const EXACT = `---
feature: 001-demo
---

# Tasks

## Phase 2 — User story US-1

- [ ] [T012] [P] [US1] Docs for the feature (docs/x.md)
- [ ] [T013] [P] [US1] Docs test: \`docs/x.md\` states the rule (test/docs-x.test.ts)
`;

const QUIET = `---
feature: 001-demo
---

# Tasks

## Phase 2 — User story US-1

- [ ] [T012] [P] [US1] Docs for the feature (docs/x.md)
- [ ] [T013] [P] [US1] Unrelated code (src/y.ts)
`;

async function analyze(cwd: string, flags: Record<string, string | boolean> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const [oLog, oErr, oWarn] = [console.log, console.error, console.warn];
  console.log = (...a: unknown[]) => void out.push(a.join(" "));
  console.error = (...a: unknown[]) => void err.push(a.join(" "));
  console.warn = (...a: unknown[]) => void err.push(a.join(" "));
  try {
    const code = await new AnalyzeCommand().run({ cwd, positionals: [], flags });
    return { code, out: out.join("\n"), err: err.join("\n"), text: [...out, ...err].join("\n") };
  } finally {
    [console.log, console.error, console.warn] = [oLog, oErr, oWarn];
  }
}

/** The sibling-read warning lines of a text run (one per finding). */
const warnings = (text: string): string[] => text.split("\n").filter((l) => /\bnames `.*`, which T\d+ writes\b/.test(l));

describe("ambykit analyze — sibling reads (039 US-1)", () => {
  it("039:FR-001: SC-001 — 038's task list before the dogfood fix, T013 naming docs/cli-reference.md, gives exactly one finding, T013 → T012", async () => {
    const r = await analyze(join(FIXTURES, "038-pre-fix"), { json: true });
    const j = JSON.parse(r.out);
    expect(j.lanes.reads).toEqual([
      { feature: "038-check-reports-decisions", phase: 1, reader: "T013", owner: "T012", paths: ["docs/cli-reference.md"] },
    ]);
  });

  it("039:FR-003: the warning names the reading task, the owning task, the path and the fix", async () => {
    const r = await analyze(project(EXACT));
    const lines = warnings(r.text);
    expect(lines).toHaveLength(1);
    const line = lines[0] ?? "";
    expect(line).toContain("001-demo phase 2");
    expect(line).toContain("T013 names `docs/x.md`, which T012 writes");
    expect(line).toContain("order T013 after T012");
    expect(r.text).toContain("Parallel tasks reading a sibling's output:");
  });

  it("039:FR-004: the finding is a warning — analyze still exits 0, in text and in --json", async () => {
    const root = project(EXACT);
    const text = await analyze(root);
    expect(text.code).toBe(0);
    expect(text.text).toContain("No cycles, dangling references, or lane conflicts.");
    const json = await analyze(root, { json: true });
    expect(json.code).toBe(0);
    expect(JSON.parse(json.out).lanes.reads).toHaveLength(1);
  });

  it("039:FR-002: a [P] task naming a file under a folder a sibling [P] task owns is reported", async () => {
    const r = await analyze(join(FIXTURES, "folder-v1"), { json: true });
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out).lanes.reads).toEqual([
      { feature: "001-demo", phase: 2, reader: "T013", owner: "T012", paths: ["docs/x.md"] },
    ]);
    const text = await analyze(join(FIXTURES, "folder-v1"));
    expect(warnings(text.text)).toHaveLength(1);
    expect(text.text).toContain("T013 names `docs/x.md`, which T012 writes");
  });

  it("039:FR-005: the same task list in the 1.x and the v2 format gives the same report", async () => {
    const v1 = await analyze(join(FIXTURES, "folder-v1"), { json: true });
    const v2 = await analyze(join(FIXTURES, "folder-v2"), { json: true });
    const reads1 = JSON.parse(v1.out).lanes.reads;
    expect(reads1).toHaveLength(1);
    expect(JSON.parse(v2.out).lanes.reads).toEqual(reads1);
    expect(v2.code).toBe(v1.code);
    const t1 = warnings((await analyze(join(FIXTURES, "folder-v1"))).text);
    const t2 = warnings((await analyze(join(FIXTURES, "folder-v2"))).text);
    expect(t2).toEqual(t1);
  });

  it("039:FR-006: --json carries lanes.reads with both task IDs and the path, beside conflicts and declarations", async () => {
    const r = await analyze(project(EXACT), { json: true });
    const j = JSON.parse(r.out);
    expect(j.lanes.conflicts).toEqual([]);
    expect(j.lanes.reads).toEqual([{ feature: "001-demo", phase: 2, reader: "T013", owner: "T012", paths: ["docs/x.md"] }]);
  });

  it("039:FR-006: without a finding the lanes.reads key is absent and the text has no warning", async () => {
    const root = project(QUIET);
    const j = JSON.parse((await analyze(root, { json: true })).out);
    expect(Object.keys(j.lanes)).not.toContain("reads");
    const text = await analyze(root);
    expect(text.code).toBe(0);
    expect(text.text).not.toContain("Parallel tasks reading a sibling's output");
    expect(warnings(text.text)).toEqual([]);
  });
});
