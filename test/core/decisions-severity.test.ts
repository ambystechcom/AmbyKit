import { describe, expect, it } from "vitest";
import {
  analyzeDecisions,
  danglingCitationLevel,
  type DecisionRecord,
  type DecisionsInput,
} from "../../src/core/decisions.js";

const r = (id: string, extra: Partial<DecisionRecord> = {}): DecisionRecord => ({
  id,
  title: id,
  status: "accepted",
  conflicts: [],
  file: `${id}.md`,
  ...extra,
});
const input = (records: DecisionRecord[], extra: Partial<DecisionsInput> = {}): DecisionsInput => ({
  records,
  invalid: [],
  indexIds: records.map((x) => x.id),
  citations: [],
  ...extra,
});
const dangling = input([r("ADR-001")], { citations: [{ id: "ADR-009", source: "specs/001/plan.md" }] });

describe("dangling-citation severity (037)", () => {
  it("037:FR-001: \"warning\" reports a dangling citation at warning level", () => {
    const issues = analyzeDecisions(dangling, { danglingCitation: "warning" });
    expect(issues).toEqual([
      expect.objectContaining({ kind: "dangling-citation", level: "warning", ids: ["ADR-009"] }),
    ]);
    expect(issues[0]!.message).toContain("specs/001/plan.md");
  });

  it("037:FR-001: \"warning\" still lists citations when there are no records, one per file", () => {
    const issues = analyzeDecisions(
      input([], {
        indexIds: null,
        citations: [
          { id: "ADR-004", source: "specs/001/spec.md" },
          { id: "ADR-004", source: "specs/002/plan.md" },
        ],
      }),
      { danglingCitation: "warning" },
    );
    expect(issues.map((i) => [i.kind, i.level])).toEqual([
      ["dangling-citation", "warning"],
      ["dangling-citation", "warning"],
    ]);
  });

  it("037:FR-002: absent option and \"error\" give error level", () => {
    for (const issues of [analyzeDecisions(dangling), analyzeDecisions(dangling, {}), analyzeDecisions(dangling, { danglingCitation: "error" })]) {
      expect(issues).toEqual([expect.objectContaining({ kind: "dangling-citation", level: "error", ids: ["ADR-009"] })]);
    }
  });

  it("037:FR-002: danglingCitationLevel returns the configured level or \"error\"", () => {
    expect(danglingCitationLevel(undefined)).toBe("error");
    expect(danglingCitationLevel(null)).toBe("error");
    expect(danglingCitationLevel({})).toBe("error");
    expect(danglingCitationLevel({ decisions: {} })).toBe("error");
    expect(danglingCitationLevel({ decisions: { danglingCitation: "error" } })).toBe("error");
    expect(danglingCitationLevel({ decisions: { danglingCitation: "warning" } })).toBe("warning");
  });

  it("037:FR-005: a duplicate id and a supersede mismatch keep error level under \"warning\"", () => {
    const issues = analyzeDecisions(
      input(
        [
          r("ADR-001"),
          r("ADR-001", { file: "ADR-001-copy.md" }),
          r("ADR-002", { supersedes: "ADR-003" }),
          r("ADR-003", { status: "accepted" }),
        ],
        { citations: [{ id: "ADR-009", source: "a.md" }] },
      ),
      { danglingCitation: "warning" },
    );
    const level = (kind: string) => issues.filter((i) => i.kind === kind).map((i) => i.level);
    expect(level("duplicate-id").length).toBeGreaterThan(0);
    expect(level("duplicate-id").every((l) => l === "error")).toBe(true);
    expect(level("supersede-mismatch").length).toBeGreaterThan(0);
    expect(level("supersede-mismatch").every((l) => l === "error")).toBe(true);
    expect(level("dangling-citation")).toEqual(["warning"]);
  });

  it("037:FR-005: the option does not change output when there are no dangling citations", () => {
    const clean = input([r("ADR-001")], { citations: [{ id: "ADR-001", source: "a.md" }] });
    expect(analyzeDecisions(clean, { danglingCitation: "warning" })).toEqual(analyzeDecisions(clean));
    expect(analyzeDecisions(clean, { danglingCitation: "warning" })).toEqual([]);
  });
});
