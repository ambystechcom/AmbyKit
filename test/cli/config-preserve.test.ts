import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AddCommand } from "../../src/cli/add.js";
import { InitCommand } from "../../src/cli/init.js";
import { planConfigUpdate } from "../../src/core/config.js";
import { hashTree } from "../helpers/tree-hash.js";
import { runCommand } from "../helpers/run-command.js";

/**
 * Audit 2026-12-23, B10 / B32 / B32b: commands that change `.amby/config.json` keep every key they do not change (extension
 * fields included) and never rewrite a config from a newer AmbyKit.
 */

const tmp = (): string => mkdtempSync(join(tmpdir(), "ambykit-cfgkeep-"));
const cfgFile = (root: string): string => join(root, ".amby", "config.json");
const readCfg = (root: string): Record<string, unknown> => JSON.parse(readFileSync(cfgFile(root), "utf8")) as Record<string, unknown>;
const writeCfg = (root: string, cfg: unknown): void => {
  mkdirSync(join(root, ".amby"), { recursive: true });
  writeFileSync(cfgFile(root), JSON.stringify(cfg, null, 2) + "\n", "utf8");
};

describe("init keeps a configured project's settings (audit B10)", () => {
  it("B10: re-running init with the same tools preserves every valid setting", async () => {
    const root = tmp();
    expect((await runCommand(new InitCommand(), root, [], { tools: "codex", yes: true })).code).toBe(0);
    const custom = {
      ...readCfg(root),
      schemaVersion: 2,
      legacyWarning: false,
      worktrees: true,
      dashboard: { icons: "ascii" },
      fleet: { roundLimit: 2 },
      trace: { roots: ["qa"] },
      mcp: { enabled: false },
    };
    writeCfg(root, custom);
    const r = await runCommand(new InitCommand(), root, [], { tools: "codex", yes: true });
    expect(r.code).toBe(0);
    expect(readCfg(root)).toEqual(custom);
  });

  it("B10: without --tools a non-interactive re-init keeps the configured tools instead of re-detecting", async () => {
    const root = tmp();
    writeCfg(root, { version: "2.0.0", tools: ["codex", "cursor"], customTeam: { name: "QA" } });
    const r = await runCommand(new InitCommand(), root, [], { yes: true });
    expect(r.code).toBe(0);
    expect(readCfg(root)).toMatchObject({ tools: ["codex", "cursor"], customTeam: { name: "QA" } });
  });

  it("B10: an explicit --tools changes only the selection and the version stamp", async () => {
    const root = tmp();
    writeCfg(root, { version: "1.6.0", schemaVersion: 2, tools: ["claude"], fleet: { roundLimit: 4 }, extra: [1, 2] });
    expect((await runCommand(new InitCommand(), root, [], { tools: "codex", yes: true })).code).toBe(0);
    const after = readCfg(root);
    expect(after["tools"]).toEqual(["codex"]);
    expect(after).toMatchObject({ schemaVersion: 2, fleet: { roundLimit: 4 }, extra: [1, 2] });
    expect(Object.keys(after)).toEqual(["version", "schemaVersion", "tools", "fleet", "extra"]);
  });

  it("B32b: init refuses a config from a newer AmbyKit and writes nothing", async () => {
    const root = tmp();
    writeCfg(root, { version: "3.0.0", schemaVersion: 3, tools: ["codex"], teamSetting: "future" });
    const before = hashTree(root);
    const r = await runCommand(new InitCommand(), root, [], { tools: "codex", yes: true });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/newer AmbyKit \(schemaVersion 3/);
    expect(hashTree(root)).toBe(before);
  });
});

describe("add changes only tools (audit B32 / B32b)", () => {
  it("B32: adding a tool keeps top-level and nested extension fields", async () => {
    const root = tmp();
    writeCfg(root, { version: "2.0.0", schemaVersion: 2, tools: ["codex"], customTeam: { name: "QA" }, dashboard: { icons: "ascii", teamView: "small" } });
    const r = await runCommand(new AddCommand(), root, ["cursor"]);
    expect(r.code).toBe(0);
    expect(readCfg(root)).toEqual({ version: "2.0.0", schemaVersion: 2, tools: ["codex", "cursor"], customTeam: { name: "QA" }, dashboard: { icons: "ascii", teamView: "small" } });
  });

  it("B32b: add refuses a config from a newer AmbyKit before writing or emitting anything", async () => {
    const root = tmp();
    writeCfg(root, { version: "1.6.0", schemaVersion: 3, tools: ["codex"], teamSetting: "future" });
    const before = hashTree(root);
    const r = await runCommand(new AddCommand(), root, ["cursor"]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/newer AmbyKit/);
    expect(hashTree(root)).toBe(before);
  });

  it("B32: add --dry-run leaves the config byte-for-byte unchanged", async () => {
    const root = tmp();
    writeCfg(root, { version: "2.0.0", tools: ["codex"], customTeam: { name: "QA" } });
    const before = readFileSync(cfgFile(root), "utf8");
    expect((await runCommand(new AddCommand(), root, ["cursor"], { "dry-run": true })).code).toBe(0);
    expect(readFileSync(cfgFile(root), "utf8")).toBe(before);
  });
});

describe("planConfigUpdate (audit B10 / B32 / B32b)", () => {
  it("keeps key order and unknown keys, and refuses invalid known fields", () => {
    const root = tmp();
    writeCfg(root, { tools: ["a"], zeta: 1, version: "1" });
    const ok = planConfigUpdate(root, (raw) => ({ ...raw, tools: ["a", "b"] }));
    expect(ok.ok && JSON.parse(ok.text)).toEqual({ tools: ["a", "b"], zeta: 1, version: "1" });
    expect(ok.ok && Object.keys(JSON.parse(ok.text))).toEqual(["tools", "zeta", "version"]);
    const bad = planConfigUpdate(root, (raw) => ({ ...raw, dashboard: { activeMinutes: 0 } }));
    expect(bad.ok).toBe(false);
  });

  it("refuses a file that is not JSON", () => {
    const root = tmp();
    mkdirSync(join(root, ".amby"));
    writeFileSync(cfgFile(root), "{ nope", "utf8");
    const plan = planConfigUpdate(root, (raw) => raw);
    expect(plan.ok).toBe(false);
  });
});
