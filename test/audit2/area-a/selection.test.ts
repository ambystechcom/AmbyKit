import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { AddCommand } from "../../../src/cli/add.js";
import { FleetCommand } from "../../../src/cli/fleet.js";
import { multiSelect } from "../../../src/cli/ui/interactive/prompt.js";
import { writeConfigUpdate } from "../../../src/core/config.js";
import { createRun, withLock } from "../../../src/core/fleet/index.js";
import { fleetRun } from "../../helpers/fleet-run-fixture.js";
import { runCommand } from "../../helpers/run-command.js";
import { preparedProject } from "../../helpers/run-fakes.js";
import { hashTree, listFiles } from "../../helpers/tree-hash.js";
import { feature, read, ready } from "./fixtures.js";

vi.mock("../../../src/cli/ui/interactive/prompt.js", { spy: true });
vi.mock("../../../src/core/config.js", { spy: true });
vi.mock("../../../src/cli/ui/callout.js", () => ({ outdatedWarning: async () => "" }));

it.each(["", "fleet-3"])("A11 preview reserves damaged run IDs under .amby/fleet/%s", async (nest) => {
  const { root } = await preparedProject(feature, 2, 1);
  const dir = join(root, ".amby/fleet", nest, feature + ".1");
  mkdirSync(join(dir, "directives"), { recursive: true });
  writeFileSync(join(dir, "run.json"), "{");
  writeFileSync(join(dir, "directives/lane-1-1.json"), '{"action":"pause"}');
  const before = hashTree(root);
  const result = await fleetRun(root, ["001"], { "dry-run": true, json: true });
  expect(result.code, result.err).toBe(0);
  expect(hashTree(root)).toBe(before);
  const plan = JSON.parse(result.out);
  expect(plan).toMatchObject({ run: feature + ".2", launched: false });
  expect(createRun(root, feature)).toMatchObject({ ok: true, run: { run: plan.run } });
  expect(read(dir, "run.json")).toBe("{");
  expect(read(dir, "directives/lane-1-1.json")).toBe('{"action":"pause"}');
});

class InteractiveAdd extends AddCommand {
  constructor() { super(); this.caps = { ...this.caps, isTTY: true }; }
}

const config = ".amby/config.json";
function addDuringPrompt(root: string, data: Record<string, unknown>) {
  vi.mocked(multiSelect).mockImplementationOnce(async () => {
    writeFileSync(join(root, config), JSON.stringify(data));
    return ["cursor"];
  });
  return runCommand(new InteractiveAdd(), root, []);
}

it("B59 merges the selection into the latest tools and retains concurrent extension data", async () => {
  const root = ready({ tools: ["codex"] });
  const data = { tools: ["codex", "claude"], custom: { other: 42 }, manageRules: false };
  const result = await addDuringPrompt(root, data);
  expect(result.code, result.err).toBe(0);
  expect(JSON.parse(read(root, config))).toEqual({ ...data, tools: ["codex", "claude", "cursor"] });
  expect(listFiles(root)).toContain(".claude/commands/amby.specify.md");
});

it.each([{ schemaVersion: 999, tools: ["codex"] }, { tools: "codex" }])(
  "B59 refuses incompatible config written during selection %j", async (data) => {
    const root = ready({ tools: ["codex"] });
    const files = listFiles(root);
    const result = await addDuringPrompt(root, data);
    expect(result.code).toBe(1);
    expect(result.err).toMatch(/schemaVersion|tools/);
    expect(read(root, config)).toBe(JSON.stringify(data));
    expect(listFiles(root)).toEqual(files);
  },
);

it("B59 reports a retry if the config changes between planning and commit", async () => {
  const actual = await vi.importActual<typeof import("../../../src/core/config.js")>("../../../src/core/config.js");
  const root = ready({ tools: ["codex"] });
  expect(withLock(root, "config", () => {}).ok).toBe(true);
  const files = listFiles(root);
  const newer = '{"tools":["claude"],"extra":true}';
  vi.mocked(writeConfigUpdate).mockImplementationOnce((base, plan) => {
    writeFileSync(join(base, config), newer);
    actual.writeConfigUpdate(base, plan);
  });
  const result = await runCommand(new AddCommand(), root, ["cursor"]);
  expect(result.code).toBe(1);
  expect(result.err).toMatch(/changed.*try again/);
  expect(read(root, config)).toBe(newer);
  expect(listFiles(root)).toEqual(files);
});

it("C07 only reports a directive for a resolved run, including the default for an empty lane", async () => {
  const root = ready();
  const cmd = (args: string[], flags: Record<string, string> = {}) => runCommand(new FleetCommand(), root, args, flags);
  const directive = (run?: string) => cmd(["directive", "001", "lane-1-1"], run ? { run } : {});
  const first = feature + ".1";
  expect.soft(await directive()).toMatchObject({ code: 1, out: "" });
  expect(createRun(root, feature, { lanes: [{ lane: "lane-1-1", assistant: "claude", tasks: ["T001"] }] }).ok).toBe(true);
  for (const run of ["", true]) {
    const invalid = await runCommand(new FleetCommand(), root, ["directive", "001", "lane-1-1"], { run });
    expect.soft(invalid).toMatchObject({ code: 1, out: "" });
  }
  expect((await cmd(["update", "001"], { run: first, pause: "lane-1-1" })).code).toBe(0);
  expect(createRun(root, feature).ok).toBe(true);
  const before = hashTree(root);
  expect(await directive(first)).toMatchObject({ code: 0, out: "pause" });
  expect(await directive(feature + ".2")).toMatchObject({ code: 0, out: "continue" });
  for (const run of [undefined, feature + ".99"]) {
    const result = await directive(run);
    expect.soft(result.code).toBe(1);
    expect.soft(result.err).toMatch(/several unfinished runs|not found/);
    expect.soft(result.out).toBe("");
  }
  expect(hashTree(root)).toBe(before);
});
