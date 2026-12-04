import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AnalyzeCommand } from "../../src/cli/analyze.js";

/**
 * Feature 039, US-2 through `ambykit analyze`: where the two tasks cannot run at the same time (or the path is the
 * reader's own, or a task is done), no sibling-read warning is printed and the output is the same as for the list
 * without the naming.
 */

/** A temp project with one feature whose tasks.md holds the given phases (1.x format). */
function project(phases: string): string {
  const root = mkdtempSync(join(tmpdir(), "ambykit-sibling-reads-quiet-"));
  mkdirSync(join(root, ".amby"), { recursive: true });
  writeFileSync(join(root, ".amby", "config.json"), JSON.stringify({ version: "0.0.0", tools: [] }));
  const dir = join(root, "specs", "001-demo");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "spec.md"), "---\nfeature: 001-demo\n---\n# Demo\n\n### US-1 — One  (priority: P1)\n\n- **status:** draft\n");
  writeFileSync(join(dir, "tasks.md"), `---\nfeature: 001-demo\n---\n\n# Tasks\n\n${phases}`);
  return root;
}

async function analyze(cwd: string, flags: Record<string, string | boolean> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const [oLog, oErr, oWarn] = [console.log, console.error, console.warn];
  console.log = (...a: unknown[]) => void out.push(a.join(" "));
  console.error = (...a: unknown[]) => void err.push(a.join(" "));
  console.warn = (...a: unknown[]) => void err.push(a.join(" "));
  try {
    const code = await new AnalyzeCommand().run({ cwd, positionals: [], flags });
    return { code, out: out.join("\n"), text: [...out, ...err].join("\n") };
  } finally {
    [console.log, console.error, console.warn] = [oLog, oErr, oWarn];
  }
}

/** Strip the temp-dir prefix so two projects' outputs compare equal. */
const scrub = (s: string, root: string): string => s.split(root).join("<root>");

/**
 * The list `named` (where a task names `docs/x.md`) must give no warning, no `lanes.reads`, exit 0, and the same text
 * and JSON as `plain` (the same list with the naming removed).
 */
async function expectQuiet(named: string, plain: string): Promise<void> {
  const a = project(named);
  const b = project(plain);
  const text = await analyze(a);
  expect(text.code).toBe(0);
  expect(text.text).not.toContain("Parallel tasks reading a sibling's output");
  expect(text.text).not.toMatch(/names `.*`, which T\d+ writes/);
  const json = await analyze(a, { json: true });
  expect(json.code).toBe(0);
  expect(Object.keys(JSON.parse(json.out).lanes)).not.toContain("reads");

  const baseText = await analyze(b);
  const baseJson = await analyze(b, { json: true });
  expect(scrub(text.text, a)).toBe(scrub(baseText.text, b));
  expect(scrub(json.out, a)).toBe(scrub(baseJson.out, b));
}

describe("ambykit analyze — no sibling-read warning where tasks do not run together (039 US-2)", () => {
  it("039:FR-007: a reading task that is not [P] is not reported", async () => {
    const list = (desc: string) => `## Phase 2 — User story US-1

- [ ] [T012] [P] [US1] Docs for the feature (docs/x.md)
- [ ] [T013] [P] [US1] Unrelated code (src/y.ts)
- [ ] [T014] [US1] ${desc} (test/docs-x.test.ts)
`;
    await expectQuiet(list("Docs test: `docs/x.md` states the rule"), list("Docs test: the page states the rule"));
  });

  it("039:FR-007: two [P] tasks in different phases are not reported", async () => {
    const list = (desc: string) => `## Phase 2 — User story US-1

- [ ] [T012] [P] [US1] Docs for the feature (docs/x.md)
- [ ] [T013] [P] [US1] Unrelated code (src/y.ts)

## Phase 3 — User story US-1

- [ ] [T020] [P] [US1] ${desc} (test/docs-x.test.ts)
- [ ] [T021] [P] [US1] More code (src/z.ts)
`;
    await expectQuiet(list("Docs test: `docs/x.md` states the rule"), list("Docs test: the page states the rule"));
  });

  it("039:FR-007: a non-parallel task between the two [P] tasks puts them in different stages — not reported", async () => {
    const list = (desc: string) => `## Phase 2 — User story US-1

- [ ] [T012] [P] [US1] Docs for the feature (docs/x.md)
- [ ] [T013] [P] [US1] Unrelated code (src/y.ts)
- [ ] [T014] [US1] Wire it up (src/w.ts)
- [ ] [T015] [P] [US1] ${desc} (test/docs-x.test.ts)
- [ ] [T016] [P] [US1] More code (src/z.ts)
`;
    await expectQuiet(list("Docs test: `docs/x.md` states the rule"), list("Docs test: the page states the rule"));
  });

  it("039:FR-007: a task naming a path it owns itself is not reported", async () => {
    const list = (desc: string) => `## Phase 2 — User story US-1

- [ ] [T012] [P] [US1] ${desc} (docs/x.md)
- [ ] [T013] [P] [US1] Unrelated code (src/y.ts)
`;
    await expectQuiet(list("Write `docs/x.md` for the feature"), list("Write the docs for the feature"));
  });

  it("039:FR-007: a checked-off owner is not reported", async () => {
    const list = (desc: string) => `## Phase 2 — User story US-1

- [x] [T012] [P] [US1] Docs for the feature (docs/x.md)
- [ ] [T013] [P] [US1] ${desc} (test/docs-x.test.ts)
- [ ] [T014] [P] [US1] Unrelated code (src/y.ts)
`;
    await expectQuiet(list("Docs test: `docs/x.md` states the rule"), list("Docs test: the page states the rule"));
  });

  it("039:FR-007: a checked-off reader is not reported", async () => {
    const list = (desc: string) => `## Phase 2 — User story US-1

- [ ] [T012] [P] [US1] Docs for the feature (docs/x.md)
- [x] [T013] [P] [US1] ${desc} (test/docs-x.test.ts)
- [ ] [T014] [P] [US1] Unrelated code (src/y.ts)
`;
    await expectQuiet(list("Docs test: `docs/x.md` states the rule"), list("Docs test: the page states the rule"));
  });
});
