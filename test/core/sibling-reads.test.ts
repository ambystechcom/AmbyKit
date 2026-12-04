import { describe, expect, it } from "vitest";
import { describeSiblingRead, namedPaths, parallelRuns, readsAmong, siblingReads } from "../../src/core/sibling-reads.js";
import { readTasks } from "../../src/core/spec-format/dispatch.js";

/**
 * Sibling reads (feature 039): a `[P]` task whose description names a file another `[P]` task of the same parallel run
 * owns. The 2.0 dogfood: 038's T013 (a docs test) ran beside T012 (the docs) and could not pass in its lane.
 */

const tasks = (md: string) => readTasks(md).tasks;
const F = "039-demo";

describe("namedPaths", () => {
  it("039:FR-002: backticks, plain text, ./ and trailing punctuation name the same normalized path", () => {
    expect(namedPaths("Test `docs/X.md` and docs/x.md, also ./docs/x.md.")).toEqual(["docs/x.md"]);
    expect(namedPaths("Update README.md and src/core/ (see https://example.com/a.md); analyze stays")).toEqual([
      "readme.md",
      "src/core",
    ]);
  });
});

describe("siblingReads", () => {
  it("039:FR-001: a [P] task naming a file a sibling [P] task owns is reported, naming both tasks and the path", () => {
    const t = tasks(`# Tasks

## Phase 2 — US-1

- [ ] [T012] [P] [US1] Docs page (docs/x.md)
- [ ] [T013] [P] [US1] Docs test: \`docs/x.md\` states the rule (test/docs.test.ts)
`);
    expect(siblingReads(F, t)).toEqual([{ feature: F, phase: 2, reader: "T013", owner: "T012", paths: ["docs/x.md"] }]);
  });

  it("039:FR-002: a path under a folder the sibling owns is reported", () => {
    const t = tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/)
- [ ] [T013] [P] Test that docs/guide/x.md exists (test/docs.test.ts)
`);
    expect(siblingReads(F, t)).toEqual([
      { feature: F, phase: 2, reader: "T013", owner: "T012", paths: ["docs/guide/x.md"] },
    ]);
  });

  it("039:FR-003: several of one sibling's paths make one finding listing them, and the message names the fix", () => {
    const t = tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/b.md, docs/a.md)
- [ ] [T013] [P] Test docs/b.md and \`docs/a.md\` (test/docs.test.ts)
`);
    const found = siblingReads(F, t);
    expect(found).toEqual([{ feature: F, phase: 2, reader: "T013", owner: "T012", paths: ["docs/a.md", "docs/b.md"] }]);
    const msg = describeSiblingRead(found[0]!);
    expect(msg).toContain("T013 names `docs/a.md`, `docs/b.md`, which T012 writes");
    expect(msg).toContain("order T013 after T012");
  });

  it("039:FR-001: two [P] tasks naming each other's file give two findings", () => {
    const t = tasks(`# Tasks

## Phase 1

- [ ] [T001] [P] Reads src/b.ts (src/a.ts)
- [ ] [T002] [P] Reads src/a.ts (src/b.ts)
`);
    expect(siblingReads(F, t).map((r) => `${r.reader}->${r.owner}`)).toEqual(["T001->T002", "T002->T001"]);
  });

  it("039:FR-001: a named path no task owns is not reported", () => {
    const t = tasks(`# Tasks

## Phase 1

- [ ] [T001] [P] Follow docs/style.md (src/a.ts)
- [ ] [T002] [P] Other (src/b.ts)
`);
    expect(siblingReads(F, t)).toEqual([]);
  });

  it("039:FR-001: a task with no paths can still read a sibling's file", () => {
    const t = tasks(`# Tasks

## Phase 1

- [ ] [T001] [P] Write src/a.ts (src/a.ts)
- [ ] [T002] [P] Review src/a.ts by hand
`);
    expect(siblingReads(F, t)).toEqual([{ feature: F, phase: 1, reader: "T002", owner: "T001", paths: ["src/a.ts"] }]);
  });

  it("039:FR-007: a task naming its own path is not reported", () => {
    const t = tasks(`# Tasks

## Phase 1

- [ ] [T001] [P] Edit src/a.ts and src/a/inner.ts (src/a.ts, src/a/)
- [ ] [T002] [P] Other (src/b.ts)
`);
    expect(siblingReads(F, t)).toEqual([]);
  });

  it("039:FR-007: a reader that is not [P] is not reported", () => {
    const t = tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/x.md)
- [ ] [T013] Test docs/x.md (test/docs.test.ts)
`);
    expect(siblingReads(F, t)).toEqual([]);
  });

  it("039:FR-007: two [P] tasks in different phases are not reported", () => {
    const t = tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/x.md)
- [ ] [T011] [P] Other (src/a.ts)

## Phase 3

- [ ] [T020] [P] Test docs/x.md (test/docs.test.ts)
- [ ] [T021] [P] Other (src/b.ts)
`);
    expect(siblingReads(F, t)).toEqual([]);
  });

  it("039:FR-007: a non-parallel task between the two [P] tasks puts them in different stages", () => {
    const t = tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/x.md)
- [ ] [T013] Wire it (src/a.ts)
- [ ] [T014] [P] Test docs/x.md (test/docs.test.ts)
`);
    expect(parallelRuns(t)).toEqual([]);
    expect(siblingReads(F, t)).toEqual([]);
  });

  it("039:FR-007: a checked-off owner or reader is not reported", () => {
    const ownerDone = tasks(`# Tasks

## Phase 2

- [x] [T012] [P] Docs (docs/x.md)
- [ ] [T013] [P] Test docs/x.md (test/docs.test.ts)
- [ ] [T014] [P] Other (src/a.ts)
`);
    const readerDone = tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/x.md)
- [x] [T013] [P] Test docs/x.md (test/docs.test.ts)
- [ ] [T014] [P] Other (src/a.ts)
`);
    expect(siblingReads(F, ownerDone)).toEqual([]);
    expect(siblingReads(F, readerDone)).toEqual([]);
  });

  it("039:FR-007: a checked-off serial task between two [P] tasks no longer separates them", () => {
    const t = tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/x.md)
- [x] [T013] Wire it (src/a.ts)
- [ ] [T014] [P] Test docs/x.md (test/docs.test.ts)
`);
    expect(siblingReads(F, t).map((r) => `${r.reader}->${r.owner}`)).toEqual(["T014->T012"]);
  });

  it("039:FR-005: the same list in 1.x and v2 form gives the same findings", () => {
    const v1 = tasks(`# Tasks

## Phase 2 — US-1

- [ ] [T012] [P] [US1] Docs (docs/)
- [ ] [T013] [P] [US1] Test \`docs/x.md\` (test/docs.test.ts)
`);
    const v2 = tasks(`---
format: 2
feature: ${F}
---

# Tasks

## Phase 2 — US-1

- [ ] [T012] [P] [US1] Docs
- [ ] [T013] [P] [US1] Test \`docs/x.md\`
\`\`\`yaml
files:
  T012: ["docs/"]
  T013: ["test/docs.test.ts"]
verify:
  check: "npm test"
\`\`\`
`);
    expect(siblingReads(F, v2)).toEqual(siblingReads(F, v1));
    expect(siblingReads(F, v2)).toHaveLength(1);
  });
});

describe("readsAmong", () => {
  it("039:FR-008: readsAmong on a set of tasks gives the pairs siblingReads reports for that run", () => {
    const t = tasks(`# Tasks

## Phase 2

- [ ] [T012] [P] Docs (docs/x.md)
- [ ] [T013] [P] Test docs/x.md (test/docs.test.ts)
- [ ] [T014] [P] Other (src/a.ts)
`);
    expect(readsAmong(t, F)).toEqual(siblingReads(F, t));
    // 040's use: a candidate stage without the owner holds no pair
    expect(readsAmong(t.filter((x) => x.id !== "T012"), F)).toEqual([]);
  });
});
