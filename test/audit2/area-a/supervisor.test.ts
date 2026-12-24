import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { acquireRunLock, readRunLock, readBudget, readLaneFile } from "../../../src/cli/run-files.js";
import { reviveForContinue } from "../../../src/cli/run-control.js";
import { isRunning } from "../../../src/cli/run-session.js";
import { advanceReviews } from "../../../src/cli/run-protocol.js";
import { collectExits, noteAdoptedExits, superviseStalls } from "../../../src/cli/run-supervisor.js";
import { FleetSupervisor } from "../../../src/cli/run-fleet-loop.js";
import { feature as fleetFeature, loop } from "../../helpers/fleet-loop-fixture.js";
import { harness, flush, tickIn } from "../../helpers/run-fakes.js";
import { addLaneCheckout } from "../../mcp/fixture.js";
import { ready, feature, tasks } from "./fixtures.js";

function oneLane(cap = 5000) {
  const root = ready();
  addLaneCheckout(root, feature, 1, 1, ["T001"], tasks);
  const h = harness({ root, feature, featureRoot: root }, { assistants: ["claude"], review: true, usage: true, budgets: { maxTokens: cap } });
  const rt = h.lane("lane-1-1");
  const pass = (role: string, round = 1, base = root) => {
    const dir = join(base, ".amby/fleet", h.run, "verdicts");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, "lane-1-1." + role + "." + round + ".json");
    writeFileSync(path, JSON.stringify({ verdict: "pass", findings: [] }));
    return path;
  };
  return { ...h, rt, pass };
}
const usage = JSON.stringify({ type: "result", is_error: false, usage: { input_tokens: 700, output_tokens: 100 } });

it("A20 serializes competing claims on the same stale supervisor PID", () => {
  const { s, run } = oneLane();
  expect(acquireRunLock(s.root, run, 100, () => false).ok).toBe(true);
  let second = false;
  const first = acquireRunLock(s.root, run, 201, () => {
    second = acquireRunLock(s.root, run, 202, () => false).ok;
    return false;
  });
  expect(Number(first.ok) + Number(second)).toBe(1);
  expect(readRunLock(s.root, run)?.pid).toBe(first.ok ? 201 : 202);
});

it("A25 waits for actual termination before restarting a stalled worker", async () => {
  const h = oneLane();
  await h.step();
  const old = h.port.starts[0]!;
  old.kill = () => old.killed.push("SIGTERM");
  h.advance(120);
  superviseStalls(h.s);
  expect(old.killed).toHaveLength(1);
  expect(h.port.starts).toHaveLength(1);
  old.finish(null, "SIGTERM");
  await h.step();
  expect(h.port.starts).toHaveLength(2);
  expect(h.rt.file.restarts).toBe(1);
});

it("A26 a nonzero exit fails a worker even after its final checkoff", async () => {
  const h = oneLane();
  await h.step();
  tickIn(h.rt.ref.root, feature, ["T001"]);
  h.port.starts[0]!.finish(7);
  await flush();
  collectExits(h.s);
  expect(h.rt.file.status).toBe("failed");
  expect(h.rt.file.exit?.code).toBe(7);
});

it("A27 a retry invalidates both old verdict locations and a failed reviewer cannot pass", async () => {
  const h = oneLane();
  h.rt.file.status = "finished";
  const old = [h.pass("qa"), h.pass("qa", 1, h.rt.ref.root)];
  advanceReviews(h.s, true);
  expect.soft(old.map(p => existsSync(p))).toEqual([false, false]);
  h.pass("qa");
  h.port.starts[0]!.finish(1, null, '{"type":"result","is_error":true}');
  await flush();
  advanceReviews(h.s, true);
  expect(h.port.starts).toHaveLength(1);
  expect(h.rt.file.status).not.toBe("ready");
});

it("A28 adopts a round-two reviewer and consumes the right verdict after exit", async () => {
  const h = oneLane();
  h.rt.file.status = "finished";
  h.rt.round = 2;
  advanceReviews(h.s, true);
  h.rt.file = readLaneFile(h.s.root, h.run, h.rt.ref.short)!;
  delete h.rt.handle;
  delete h.rt.stage;
  h.rt.job = "worker";
  h.rt.round = 1;
  reviveForContinue(h.s);
  expect(isRunning(h.s, h.rt)).toBe(true);
  expect(h.rt.round).toBe(2);
  h.pass("qa", 2);
  h.port.starts[0]!.finish();
  await flush();
  noteAdoptedExits(h.s);
  advanceReviews(h.s, true);
  expect(h.rt.job).toBe("architect");
  expect(h.port.starts).toHaveLength(2);
});

it("A28 a live legacy reviewer is allowed to exit before a fresh review starts", async () => {
  const h = oneLane();
  h.rt.file.status = "reviewing";
  h.rt.file.pid = h.port.spawn({ exe: "test", cwd: h.rt.ref.root, args: [] }).pid;
  reviveForContinue(h.s);
  await h.step();
  expect(h.port.starts).toHaveLength(1);
  h.port.starts[0]!.finish();
  await h.step();
  expect(h.rt.job).toBe("qa");
  expect(h.port.starts).toHaveLength(2);
});

it("A29 meters reviews before starting another one and enforces the ceiling", async () => {
  for (const cap of [100, 5000]) {
    const h = oneLane(cap);
    h.rt.file.status = "finished";
    await h.step();
    h.pass("qa");
    h.port.starts[0]!.finish(0, null, usage);
    await h.step();
    expect(readBudget(h.s.root, h.run).tokensUsed).toBe(800);
    if (cap === 100) {
      expect(h.s.stopReason).toContain("token");
      expect(h.port.starts).toHaveLength(1);
    } else {
      h.pass("architect");
      h.port.starts[1]!.finish(0, null, usage);
      await flush();
      advanceReviews(h.s, true);
      expect(readBudget(h.s.root, h.run).tokensUsed).toBe(1600);
    }
  }
});

it("A30 budget stops leave finished runs alone and continuation keeps their usage", async () => {
  const h = loop([fleetFeature("a"), fleetFeature("b")], { budgets: { maxTasks: 4, maxTokens: 500 }, usage: true });
  await h.sup.tick();
  const a = h.fakes.get("a")!, b = h.fakes.get("b")!;
  a.usage = { elapsedMs: 1, tasksUsed: 4, tokensUsed: 300 };
  b.usage = { elapsedMs: 1, tasksUsed: 1, tokensUsed: 300 };
  a.finish();
  expect((await h.sup.tick())?.kind).toBe("budget");
  expect.soft(a.stopped).toBeUndefined();
  expect(b.stopped).toBeTruthy();
  const deps = {
    begin: async () => ({ ok: false as const, reason: "unexpected start" }),
    save: () => {}, say: () => {}, reportsUsage: true, completedMeter: () => a.meter(),
  };
  const resumed = new FleetSupervisor(h.rec, deps, [b]);
  const before = b.ticks;
  b.stop = () => { expect(b.ticks).toBe(before); };
  expect((await resumed.tick())?.kind).toBe("budget");
});
