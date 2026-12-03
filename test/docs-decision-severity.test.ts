import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "..");
const read = (...p: string[]): string => readFileSync(resolve(root, ...p), "utf8");

function between(doc: string, start: string, end: string): string {
  const from = doc.indexOf(start);
  expect(from, `section starting with ${start}`).toBeGreaterThanOrEqual(0);
  const to = doc.indexOf(end, from + start.length);
  return doc.slice(from, to === -1 ? undefined : to);
}

function expectSettingDocumented(text: string): void {
  expect(text).toContain("decisions.danglingCitation");
  expect(text).toContain('"error"');
  expect(text).toContain('"warning"');
  expect(text).toMatch(/default/i);
  expect(text).toContain('{ "decisions": { "danglingCitation": "warning" } }');
}

describe("dangling-citation severity docs (feature 037)", () => {
  it("037:FR-006: the analyze section of the CLI reference names the setting, both values and the default", () => {
    const cli = read("docs", "cli-reference.md");
    const decisions = between(cli, "- **Decisions**", "```bash");
    expectSettingDocumented(decisions);
    expect(decisions).toMatch(/"error"` \(the default\)/);
  });

  it("037:FR-006: the decision-record page names the setting, both values and the default", () => {
    const page = read("docs", "artifacts", "decision-record.md");
    const section = between(page, "### Severity of dangling citations", "\n#");
    expectSettingDocumented(section);
    expect(section).toMatch(/"error"` \(the default/);
  });

  it("037:FR-006: 022's plan marks open decision 1 as resolved by 037", () => {
    const plan = read("specs", "022-amby-decide", "plan.md");
    const open = between(plan, "## Open decisions", "\n2. ");
    expect(open).toMatch(/1\. \*\*Dangling `ADR-###` citation severity\.\*\* Resolved/);
    expect(open).toContain("037");
    expect(open).toContain("decisions.danglingCitation");
  });
});
