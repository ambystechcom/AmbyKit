import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "..");

function checkSection(doc: string): string {
  const start = "## `ambykit check`";
  const from = doc.indexOf(start);
  expect(from, "the `ambykit check` section").toBeGreaterThanOrEqual(0);
  const to = doc.indexOf("\n## ", from + start.length);
  return doc.slice(from, to === -1 ? undefined : to);
}

describe("check reports decision problems docs (feature 038)", () => {
  it("038:FR-007: the check section of the CLI reference says it reports decision-record problems", () => {
    const section = checkSection(readFileSync(resolve(root, "docs", "cli-reference.md"), "utf8"));
    expect(section).toMatch(/decision records/i);
    expect(section).toContain("decisions.danglingCitation");
    expect(section).toContain("ADR-###");
  });
});
