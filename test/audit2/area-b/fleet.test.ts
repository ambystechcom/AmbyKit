import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { readMarkers } from "../../../src/core/activity.js";
import { reportActivity } from "../../../src/core/report.js";
import { createRun, damagedRuns, nextRunId, readRun, resolveRun } from "../../../src/core/fleet/runs.js";
import { claimFiles, readClaims, releaseClaims } from "../../../src/core/fleet/claims.js";
import { readDirective, writeDirective } from "../../../src/core/fleet/directives.js";
import { laneStatus } from "../../../src/core/fleet/lane-status.js";
import { withLock } from "../../../src/core/fleet/lock.js";
import { project } from "./project.js";

const feature = "001-alpha";
const lane = "lane-1-1";
const init = { lanes: [{ lane: feature + "." + lane, assistant: "codex", tasks: ["T001"] }] };
const claim = { task: "T001", worker: "A", files: ["src/a.ts"] };
function start(root: string) {
  const result = createRun(root, feature, init);
  if (!result.ok) throw Error(result.warning);
  return result.run.run;
}

it("B61 A18 lane claims contend with the primary claims lock", () => {
  const { root } = project();
  const run = start(root);
  const checkout = join(root, ".worktrees", feature + "." + lane);
  mkdirSync(join(checkout, ".amby"), { recursive: true });
  const held = withLock(root, "claims-" + run, () => claimFiles(checkout, run, claim));
  expect(held).toMatchObject({ ok: true, value: { ok: false, error: expect.stringMatching(/busy/) } });
  expect(readClaims(root, run)).toEqual({});
  expect(claimFiles(checkout, run, claim).ok).toBe(true);
  expect(claimFiles(root, run, { ...claim, worker: "B", files: ["src/b.ts"] }).ok).toBe(true);
  expect(Object.keys(readClaims(root, run))).toEqual(["src/a.ts", "src/b.ts"]);
});

it("A19 distinguishes a busy release from a successful no-op", () => {
  const { root } = project();
  const run = start(root);
  expect(claimFiles(root, run, claim).ok).toBe(true);
  const held = withLock(root, "claims-" + run, () => releaseClaims(root, run, "T001"));
  expect(held).toMatchObject({ ok: true, value: { ok: false, error: expect.stringMatching(/busy/) } });
  expect(Object.keys(readClaims(root, run))).toEqual(["src/a.ts"]);
  expect(releaseClaims(root, run, "T001")).toEqual(["src/a.ts"]);
  expect(releaseClaims(root, run, "T001")).toEqual([]);
});

it("B62 never steals an old lock while its owner is alive", () => {
  const { root } = project();
  const now = Date.now();
  const out = withLock(root, "owner", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 31_000);
    try {
      return withLock(root, "owner", () => 2, { waitMs: 0 });
    } finally {
      clock.mockRestore();
    }
  });
  expect(out).toMatchObject({ ok: true, value: { ok: false } });
});

it("B62 an old owner never releases a successor's lock", () => {
  const { root, write, read } = project();
  const path = ".amby/locks/owner.lock";
  const successor = JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token: "next" });
  withLock(root, "owner", () => write(path, successor));
  expect(read(path)).toBe(successor);
});

it.each(["", "fleet-1/"])("B63 A11 reserves damaged run directories under fleet/%s", (parent) => {
  const { root, write, read } = project();
  const first = feature + ".1";
  const folder = ".amby/fleet/" + parent + first;
  write(folder + "/run.json", "{");
  write(folder + "/directives/" + lane + ".json", JSON.stringify({ action: "stop", at: new Date().toISOString() }));
  const preview = nextRunId(root, feature);
  const run = start(root);
  expect(run).toBe(feature + ".2");
  expect(preview).toBe(run);
  expect(readDirective(root, run, lane)).toBeNull();
  expect(read(folder + "/run.json")).toBe("{");
  expect(damagedRuns(root, feature)).toContain(first);
});

it("B64 requires the run record and feature to agree", () => {
  const { root, write } = project();
  const run = start(root);
  expect(resolveRun(root, "002-beta", run).ok).toBe(false);
  expect(writeDirective(root, { feature: "002-beta", run, lane, action: "pause" }).ok).toBe(false);
  expect(readDirective(root, run, lane)).toBeNull();
  write(".amby/fleet/" + run + "/run.json", JSON.stringify({ ...readRun(root, run), run: "002-beta.1" }));
  expect(resolveRun(root, feature, run).ok).toBe(false);
});

it("B65 isolates reports and directive acknowledgments by run", () => {
  const { root } = project();
  const run = start(root);
  const other = start(root);
  const now = Date.now();
  const input = { feature, lane, agent: "codex", phase: "working", fleet: true };
  expect(writeDirective(root, { feature, lane, run, action: "stop", now: new Date(now) }).ok).toBe(true);
  expect(reportActivity(root, { ...input, run: other, state: "done", now: new Date(now + 1000) }).ack).toBe(true);
  expect(laneStatus(root, { feature, run, lane, now: now + 2000 })).toMatchObject({
    state: "unreported", directive: { action: "stop", status: "pending" },
  });
  expect(reportActivity(root, { ...input, run, state: "working", now: new Date(now + 3000) }).ack).toBe(true);
  expect(readMarkers(root).map((m) => m.run).sort()).toEqual([run, other]);
  expect(laneStatus(root, { feature, run: other, lane })).toMatchObject({ state: "done" });
});

it.each(["lanes", "gates"])("B66 detects corrupt %s before directive planning", (field) => {
  const { root, write } = project();
  const run = start(root);
  write(".amby/fleet/" + run + "/run.json", JSON.stringify({ ...readRun(root, run), [field]: [null] }));
  expect(readRun(root, run)).toBeNull();
  expect(damagedRuns(root, feature)).toContain(run);
  expect(writeDirective(root, { feature, run, lane, action: "pause" }).ok).toBe(false);
});

it("B67 normalizes both new and previously persisted claim aliases", () => {
  const { root, write } = project();
  const run = start(root);
  expect(claimFiles(root, run, claim).ok).toBe(true);
  expect(claimFiles(root, run, { task: "T002", worker: "B", files: ["src/./a.ts"] })).toMatchObject({
    ok: false, refused: { owner: "A" },
  });
  write(".amby/fleet/" + run + "/claims.json", JSON.stringify({ "src/./a.ts": readClaims(root, run)["src/a.ts"] }));
  expect(Object.keys(readClaims(root, run))).toEqual(["src/a.ts"]);
});

it.each([undefined, lane])("B82 round-trips dotted agent names in lane %s", (selected) => {
  const { root } = project();
  const agent = "assistant.local";
  expect(reportActivity(root, { feature, lane: selected, phase: "working", agent }).ack).toBe(true);
  expect(readMarkers(root)).toMatchObject([{ feature, agent }]);
});
