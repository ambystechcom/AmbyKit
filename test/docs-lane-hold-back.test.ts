import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { describeHeld, describeOneShotRead } from "../src/cli/lane.js";

const root = resolve(__dirname, "..");
const read = (...p: string[]): string => readFileSync(resolve(root, ...p), "utf8");

/** A `## ` section of the CLI reference: from the heading matching `heading` to the next `## ` heading. */
function section(heading: RegExp): string {
  const cli = read("docs", "cli-reference.md");
  const start = cli.search(heading);
  expect(start, `heading ${heading}`).toBeGreaterThanOrEqual(0);
  const rest = cli.slice(start);
  const next = rest.slice(1).search(/^## /m);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

const laneSection = (): string => section(/^## `ambykit lane /m);
const runSection = (): string => section(/^## `ambykit run /m);

describe("lane hold-back docs (feature 040)", () => {
  it("040:FR-008: the lane section describes the --next hold-back, the cycle rule and held in --json", () => {
    const s = laneSection();
    expect(s).toContain("**Sibling reads.**");
    expect(s).toContain("**holds it back**");
    expect(s).toMatch(/later stage of the same phase/);
    expect(s).toMatch(/one listed first in `tasks\.md` runs first/);
    expect(s).toContain("`held`");
    expect(s).toContain("[{ task, waitsFor, paths }]");
    expect(s).toMatch(/absent when nothing is held/);
  });

  it("040:FR-008: the lane section's held line is the line lane --next prints", () => {
    const line = describeHeld({ task: "T013", waitsFor: ["T012"], paths: ["docs/x.md"] });
    expect(laneSection()).toContain(line);
  });

  it("040:FR-008: the lane section describes the one-shot warning with the line lane prints", () => {
    const s = laneSection();
    expect(s).toMatch(/still prepares the lanes and keeps its exit status/);
    expect(s).toContain("**warning**");
    const line = describeOneShotRead("015-slug", {
      feature: "015-slug",
      phase: 2,
      reader: "T013",
      owner: "T012",
      paths: ["docs/x.md"],
    });
    expect(s).toContain(line);
  });

  it("040:FR-008: the run section says a sibling reader is held back to a later stage", () => {
    const s = runSection();
    expect(s).toMatch(/\*\*held\s+back\*\*/);
    expect(s).toMatch(/later stage of the same phase/);
    expect(s).toMatch(/Sibling reads/);
  });

  it("040:FR-008: the changelog names the hold-back under Unreleased", () => {
    const changelog = read("CHANGELOG.md");
    const from = changelog.search(/^## \[(Unreleased|2\.0\.0)\]/m); // [2.0.0] once released
    expect(from).toBeGreaterThanOrEqual(0);
    const to = changelog.indexOf("\n## [", from + 1);
    const unreleased = changelog.slice(from, to === -1 ? undefined : to);
    expect(unreleased).toContain("040");
    expect(unreleased).toMatch(/held? back|hold-back|holds/i);
  });
});
