import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { siblingReads } from "../../src/core/sibling-reads.js";
import { readTasks } from "../../src/core/spec-format/dispatch.js";

/**
 * SC-002 (feature 039): the sibling-read check over this repository's own specs reports only pairs a person has
 * confirmed as real parallel pairs. Every `specs/<feature>/tasks.md` is read through the format dispatcher (1.x and v2,
 * legacy reading forced on so no 1.x list is skipped) and run through `siblingReads`. A new finding fails the test:
 * either fix the task list (order the reader after the owner) or, once a person confirms the pair is real and
 * intended, list it in `confirmed` with the reason.
 */
const root = join(import.meta.dirname, "..", "..");
const specsDir = join(root, "specs");
const features = readdirSync(specsDir)
  .filter((d) => existsSync(join(specsDir, d, "tasks.md")))
  .sort();

/** Pairs confirmed by a person as real sibling reads, as `feature reader→owner`. None today. */
const confirmed: string[] = [];

const key = (r: { feature: string; reader: string; owner: string }) => `${r.feature} ${r.reader}→${r.owner}`;

describe("039 sibling reads over this repository's specs", () => {
  it("039:FR-001: siblingReads over every specs/*/tasks.md reports only pairs a person confirmed (SC-002)", () => {
    expect(features.length).toBeGreaterThan(30);
    let tasksSeen = 0;
    const found: string[] = [];
    for (const feature of features) {
      const file = join(specsDir, feature, "tasks.md");
      const { tasks } = readTasks(readFileSync(file, "utf8"), { file, legacyReading: "on" });
      tasksSeen += tasks.length;
      for (const r of siblingReads(feature, tasks)) found.push(`${key(r)} [${r.paths.join(", ")}]`);
    }
    // The read is real: the repo holds hundreds of tasks, so an empty result is not a parse that saw nothing.
    expect(tasksSeen).toBeGreaterThan(100);
    expect(found.filter((f) => !confirmed.some((c) => f.startsWith(`${c} `)))).toEqual([]);
  });
});
