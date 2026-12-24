import { existsSync, mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { expect, it, vi } from "vitest";
import { FleetCommand } from "../../../src/cli/fleet.js";
import { LaneCommand } from "../../../src/cli/lane.js";
import { McpCommand } from "../../../src/cli/mcp.js";
import { parseArgs } from "../../../src/cli/main.js";
import { RunCommand } from "../../../src/cli/run.js";
import { mergeLanes } from "../../../src/core/lane-merge.js";
import { readClaims, readRun } from "../../../src/core/fleet/index.js";
import { runCommand } from "../../helpers/run-command.js";
import { hashTree } from "../../helpers/tree-hash.js";
import { THREE, fleetProject } from "../../helpers/fleet-plan-fixture.js";
import { fakePort, fleetRun } from "../../helpers/fleet-run-fixture.js";
import { feature, read, ready } from "./fixtures.js";

vi.mock("../../../src/core/git.js", { spy: true });
vi.mock("../../../src/core/lane-merge.js", { spy: true });

const dry = { "dry-run": true };
const id = feature + ".1";
const fleet = (root: string, args: string[], flags: Record<string, string | boolean> = {}) =>
  runCommand(new FleetCommand(), root, args, flags);
async function started(limit = 2) {
  const root = ready({ fleet: { restartLimit: limit } });
  expect((await fleet(root, ["start", "001"])).code).toBe(0);
  for (const n of [1, 2]) {
    const r = await fleet(root, ["update", "001"], { "worker-start": "lane-1-" + n, assistant: "claude", tasks: "T00" + n });
    expect(r.code, r.err).toBe(0);
  }
  return root;
}

it("A01 refuses a dry-run merge before calling the mutating merge helper", async () => {
  const git = await import("../../../src/core/git.js");
  vi.mocked(git.isRepo).mockReturnValueOnce(true);
  const merge = vi.mocked(mergeLanes).mockImplementationOnce(() => { throw Error("called merge"); });
  const result = await runCommand(new LaneCommand(), ready(), ["merge", feature, "1-1"], dry);
  expect(merge).not.toHaveBeenCalled();
  expect(result.err).toContain("--dry-run");
});

it("A02 rejects fleet script export without preparing or launching anything", async () => {
  const root = fleetProject(THREE);
  const port = fakePort();
  const r = await fleetRun(root, ["030", "031"], { "emit-script": true, yes: true, assistant: "claude" }, { port, deps: {
    sleep: async () => { throw Error("unexpected supervision"); },
  } });
  expect(existsSync(join(root, ".amby/fleet"))).toBe(false);
  expect(r.err).toContain("--emit-script");
  expect(r.code).toBe(1);
  expect(port.starts).toHaveLength(0);
});

async function mcp(root: string, name: string, args: Record<string, string>, flags = {}) {
  const input = Readable.from([JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) + "\n"]);
  const output = new PassThrough();
  const r = await runCommand(new McpCommand({ input, output }), root, [], flags);
  return { ...r, reply: String(output.read() ?? "") };
}

it("A03 refuses MCP dry-run before reading a write request", async () => {
  const root = ready();
  const before = hashTree(root);
  const r = await mcp(root, "tick_task", { feature, task: "T001" }, dry);
  expect(hashTree(root)).toEqual(before);
  expect(r.code).toBe(1);
  expect(r.err).toContain("--dry-run");
  expect(r.reply).toBe("");
});

it("A09 rejects a story qualifier that disagrees with the feature", async () => {
  const root = ready();
  const path = "specs/001-alpha/spec.md";
  const before = read(root, path);
  const set = (story: string) => mcp(root, "set_story_status", { feature, story, status: "done" });
  const r = await set("002:US-1");
  expect(read(root, path)).toBe(before);
  expect(r.reply).toMatch(/error|does not match/i);
  await set("001:US-1");
  expect(read(root, path)).toContain("**status:** done");
});

it("A10 refuses a different feature's run in preview and real updates", async () => {
  const root = await started();
  const before = hashTree(root);
  for (const preview of [true, false]) {
    const r = await fleet(root, ["update", "002"], { phase: "5", run: id, "dry-run": preview });
    expect(r.code).toBe(1);
    expect(hashTree(root)).toEqual(before);
  }
  expect(readRun(root, id)?.phase).toBe(1);
  const mismatch = await runCommand(new RunCommand(), root, ["002"], { "continue-run": id, yes: true });
  expect(mismatch.code).toBe(1);
  expect(mismatch.err).toContain("does not belong");
  expect(hashTree(root)).toEqual(before);
});

it("A12 rejects accidental broadcast with a stray positional lane", async () => {
  const root = await started();
  const before = hashTree(root);
  const parsed = parseArgs(["update", "001", "--pause", "lane-1-1"]);
  expect((await fleet(root, parsed.positionals, parsed.flags)).code).toBe(1);
  expect(hashTree(root)).toEqual(before);
  expect((await fleet(root, ["update", "001"], { pause: "lane-1-1" })).code).toBe(0);
  expect(existsSync(join(root, ".amby/fleet", id, "directives/lane-1-2.json"))).toBe(false);
});

it("A13 treats paths after -- as literal positionals", () => {
  expect(parseArgs(["files", "001", "T001", "--", "-docs.md", "--json", "other.md"])).toEqual({
    positionals: ["files", "001", "T001", "-docs.md", "--json", "other.md"], flags: {},
  });
});

it("A16 validates every flag before persisting an exhausted restart", async () => {
  const root = await started(0);
  const before = hashTree(root);
  for (const extra of [{ done: true }, { pause: "lane-3-9" }]) {
    expect((await fleet(root, ["update", "001"], { restart: "lane-1-1", ...extra })).code).toBe(1);
    expect(hashTree(root)).toEqual(before);
  }
  expect((await fleet(root, ["update", "001"], { restart: "lane-1-1" })).code).toBe(1);
  expect(readRun(root, id)?.status).toBe("waiting-person");
});

it("A17 isolates implicit claim owners by task and preserves retry", async () => {
  const root = await started();
  const claim = (task: string) => fleet(root, ["claim", "001", task, "src/a.ts"]);
  expect((await claim("T001")).code).toBe(0);
  expect((await claim("T001")).code).toBe(0);
  expect((await claim("T002")).code).toBe(1);
  expect(readClaims(root, id)["src/a.ts"]?.task).toBe("T001");
});

it("A19 reports contention on release and leaves the existing claim intact", async () => {
  const root = await started();
  expect((await fleet(root, ["claim", "001", "T001", "src/a.ts"])).code).toBe(0);
  const lock = join(root, ".amby/locks/claims-" + id + ".lock");
  mkdirSync(join(root, ".amby/locks"), { recursive: true });
  writeFileSync(lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { flag: "wx" });
  const release = () => fleet(root, ["release", "001", "T001"]);
  const failed = await release();
  expect(failed.code).toBe(1);
  expect(failed.err).toMatch(/busy|lock/);
  expect(readClaims(root, id)["src/a.ts"]?.task).toBe("T001");
  unlinkSync(lock);
  expect((await release()).out).toContain("released src/a.ts");
  expect((await release()).out).toContain("held no claims");
});

it("A31 returns one JSON object for empty rebuild and unprepared preview", async () => {
  const root = ready();
  const rebuild = await fleet(root, ["status", "001"], { rebuild: true, json: true });
  const preview = await runCommand(new RunCommand(), root, ["001"], { ...dry, yes: true, json: true });
  expect(JSON.parse(rebuild.out)).toMatchObject({ feature, rebuilt: [] });
  expect(JSON.parse(preview.out)).toMatchObject({ feature, launched: false });
  const dir = join(root, ".amby/fleet", id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "run.json"), "{");
  for (const dryRun of [true, false]) {
    const result = await fleet(root, ["status", "001"], { rebuild: true, json: true, "dry-run": dryRun });
    expect(result.code).toBe(0);
    expect(JSON.parse(result.out)).toMatchObject({ feature, dryRun, rebuilt: [{ run: id, checked: 0 }] });
    if (dryRun) expect(read(dir, "run.json")).toBe("{");
  }
});
