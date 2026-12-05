import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { describeSiblingRead } from "../src/core/sibling-reads.js";

const root = resolve(__dirname, "..");
const read = (...p: string[]): string => readFileSync(resolve(root, ...p), "utf8");

function between(doc: string, start: string, end: string): string {
  const from = doc.indexOf(start);
  expect(from, `section starting with ${start}`).toBeGreaterThanOrEqual(0);
  const to = doc.indexOf(end, from + start.length);
  return doc.slice(from, to === -1 ? undefined : to);
}

/** The `ambykit analyze` section of the CLI reference: from its heading to the next `## ` heading. */
function analyzeSection(): string {
  const cli = read("docs", "cli-reference.md");
  const start = cli.search(/^#+ .*ambykit analyze/m);
  expect(start, "the ambykit analyze heading").toBeGreaterThanOrEqual(0);
  const rest = cli.slice(start);
  const next = rest.slice(1).search(/^## /m);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

describe("sibling-read docs (feature 039)", () => {
  it("039:FR-009: the analyze section of the CLI reference names the sibling-read warning and the fix", () => {
    const section = analyzeSection();
    expect(section).toContain("**sibling reads**");
    expect(section).toMatch(/a warning; the exit code never changes/);
    expect(section).toContain("Parallel tasks reading");
    expect(section).toMatch(/order T013 after T012/);
  });

  it("039:FR-009: the CLI reference's example line is the line analyze prints", () => {
    const section = analyzeSection();
    const example = describeSiblingRead({
      feature: "039-slug",
      phase: 2,
      reader: "T013",
      owner: "T012",
      paths: ["docs/x.md"],
    });
    expect(section).toContain(example);
  });

  it("039:FR-009: the CLI reference documents lanes.reads in --json with its shape", () => {
    const section = analyzeSection();
    expect(section).toContain("`lanes.reads`");
    expect(section).toContain("{feature, phase, reader, owner, paths}");
    expect(section).toMatch(/present only when there is at least one/);
    expect(section).toMatch(/--json .*lanes\.reads/);
  });

  it("039:FR-009: the tasks artifact page states the [P] rule and names the analyze warning", () => {
    const page = read("docs", "artifacts", "tasks.md");
    const rule = between(page, "- **`[P]`**", "\n- **");
    expect(rule).toMatch(/must not test or read a file that another `\[P\]` task/);
    expect(rule).toMatch(/Order such a task after the one it reads/);
    expect(rule).toContain("ambykit analyze");
    expect(rule).toContain("sibling read");
  });

  it("039:FR-009: the changelog names the sibling-read warning under Unreleased", () => {
    const changelog = read("CHANGELOG.md");
    const unreleased = between(changelog, changelog.includes("## [2.0.0]") ? "## [2.0.0]" : "## [Unreleased]", "\n## ["); // [2.0.0] once released
    expect(unreleased).toContain("sibling read");
    expect(unreleased).toContain("039");
  });
});
