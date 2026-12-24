import { expect, it } from "vitest";
import { featureDirOf, tickTask, setStoryStatus } from "../../../src/core/tasks-edit.js";
import { buildGraph } from "../../../src/core/graph.js";
import { scopeToFeature } from "../../../src/core/graph-scope.js";
import { criticalPath } from "../../../src/core/graph-paths.js";
import { findFeature, loadProject } from "../../../src/core/query.js";
import { readFeatures } from "../../../src/core/features.js";
import { readFleetInput } from "../../../src/core/fleet-plan/read.js";
import { buildFleetPlan } from "../../../src/core/fleet-plan/plan.js";
import { readTraceSources } from "../../../src/core/trace-io.js";
import { buildMatrix, uncoveredCount } from "../../../src/core/trace.js";
import { project } from "./project.js";

function features(items: Record<string, string>) {
  const fixture = project();
  for (const [dir, dep] of Object.entries(items)) {
    const prefix = "specs/" + dir + "/";
    fixture.write(prefix + "spec.md", "---\nformat: 2\nstatus: ready\ndepends-on: [" + dep +
      "]\nstories:\n  - id: US-1\n    status: ready\n---\n### US-1 - Test\n");
    fixture.write(prefix + "plan.md", "# Plan\n");
    fixture.write(prefix + "tasks.md", "## Phase 1\n- [ ] [T001] Test (src/" + dir + ".ts)\n");
  }
  const plan = (...args: string[]) => buildFleetPlan({
    ...readFleetInput(fixture.root), args, caps: { total: 2, perType: 2 }, budgets: { wallClockMinutes: 60, maxTasks: 10 },
  });
  return { ...fixture, plan, graph: () => buildGraph(readFeatures(fixture.root).features) };
}

it("B60 A08 refuses ambiguous short numbers and accepts exact names", () => {
  const { root, plan, read } = features({ "008-a": "", "008-b": "" });
  expect(tickTask(root, "008", "T001")).toMatchObject({ ok: false, error: expect.stringMatching(/008-a.*008-b/) });
  expect(setStoryStatus(root, "008", "US-1", "done")).toMatchObject({ ok: false, error: expect.stringMatching(/008-a.*008-b/) });
  expect(() => featureDirOf(root, "008")).toThrow(/008-a.*008-b/);
  expect(plan("8")).toMatchObject({ ok: false, errors: [{ message: expect.stringMatching(/008-a.*008-b/) }] });
  expect(tickTask(root, "008-b", "T001").ok).toBe(true);
  expect(read("specs/008-a/tasks.md")).toContain("[ ]");
  expect(read("specs/008-b/tasks.md")).toContain("[x]");
});

it.each(["010", '"010"', "10"])("B69 resolves decimal feature %s to the same target", (ref) => {
  const { graph } = features({ "008-eight": "", "010-ten": "", "011-eleven": ref });
  expect(graph().featureEdges).toMatchObject([{ from: "011-eleven", to: "010-ten" }]);
});

it("B70 blocks only selected features with unresolved prerequisites", () => {
  const { plan } = features({ "001-a": "999", "002-b": "" });
  expect(plan("001", "002")).toMatchObject({ ok: false, errors: [{ message: expect.stringMatching(/001-a.*999/) }] });
  expect(plan("002").ok).toBe(true);
});

it("B71 keeps broken feature edges and expands only one hop", () => {
  const { graph } = features({ "001-a": '"002"', "002-b": '"003"', "003-c": '"999"' });
  expect(scopeToFeature(graph(), "003")?.broken).toMatchObject([{ from: "003-c", to: "999" }]);
  expect(scopeToFeature(graph(), "001")?.nodes.map((n) => n.feature)).toEqual(["001-a", "002-b"]);
});

function stories(deps: number[][]) {
  const { graph, write } = features({ "001-a": "" });
  write("specs/001-a/spec.md", deps.map((refs, i) => "### US-" + (i + 1) + " - Demo\n" +
    (refs.length ? "- **depends-on:** " + refs.map((r) => "US-" + r).join(", ") + "\n" : "")).join(""));
  return graph();
}

it("B72 visits the first candidate for the critical path and retains stable ties", () => {
  expect(criticalPath(stories([[2], []])).map((n) => n.story)).toEqual(["US-2", "US-1"]);
  expect(criticalPath(stories([[], []])).map((n) => n.story)).toEqual(["US-1"]);
});

it("B73 excludes every member of overlapping cycles and reports real cycle paths", () => {
  const g = stories([[2, 3], [1], [2]]);
  expect(new Set(g.cycles.flatMap((c) => c.stories))).toEqual(new Set(g.nodes.map((n) => n.key)));
  expect(criticalPath(g)).toEqual([]);
  for (const { stories: path } of g.cycles) {
    path.forEach((from, i) => expect(g.edges).toContainEqual(expect.objectContaining({ from, to: path[(i + 1) % path.length] })));
  }
});

it("B74 reports ambiguous requirement citations without attributing coverage twice", () => {
  const { root, write } = project();
  for (const dir of ["008-a", "008-b"]) write("specs/" + dir + "/spec.md", "- FR-001  Requirement for " + dir + "\n");
  write("test/a.test.ts", 'it("008:FR-001: checks a", () => {});\n');
  const report = buildMatrix(readTraceSources(root));
  expect(report.ambiguous).toMatchObject([{ features: ["008-a", "008-b"] }]);
  expect(uncoveredCount(report)).toBe(2);
});

it("B60 refuses ambiguous feature queries and scoped graph shortcuts as well as writes", () => {
  const { root, graph } = features({ "008-a": "", "008-b": "" });
  expect(findFeature(loadProject(root), "008")).toMatchObject({ error: expect.stringMatching(/008-a.*008-b/) });
  expect(() => scopeToFeature(graph(), "008")).toThrow(/008-a.*008-b/);
  expect(scopeToFeature(graph(), "008-b")?.nodes.map((n) => n.feature)).toEqual(["008-b"]);
});
