import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { expect, it, vi } from "vitest";
import { CheckCommand } from "../../../src/cli/check.js";
import { InitCommand } from "../../../src/cli/init.js";
import { SyncCommand } from "../../../src/cli/sync.js";
import { RestoreCommand } from "../../../src/cli/restore.js";
import { UpdateCommand } from "../../../src/cli/update.js";
import { applyFiles, backupFileVerified, listBackups, restoreLatestBackup } from "../../../src/cli/io/fsops.js";
import { parseArgs } from "../../../src/cli/main.js";
import { runCommand } from "../../helpers/run-command.js";
import { hashTree } from "../../helpers/tree-hash.js";
import { read, temp } from "./fixtures.js";

vi.mock("node:os", async (original) => ({
  ...(await original<typeof import("node:os")>()),
  homedir: vi.fn(() => { throw Error("home must be isolated"); }),
}));
vi.mock("../../../src/cli/ui/callout.js", async (original) => ({
  ...(await original<typeof import("../../../src/cli/ui/callout.js")>()), outdatedWarning: async () => "",
}));
vi.mock("../../../src/cli/ui/interactive/prompt.js", async (original) => {
  const api = await original<typeof import("../../../src/cli/ui/interactive/prompt.js")>();
  return { ...api, confirm: async () => false,
    multiSelect: async (...[, args]: Parameters<typeof api.multiSelect>) =>
      api.selectedValues(api.initPromptState(args.options, args.preselected)) };
});

class OfflineUpdate extends UpdateCommand {
  protected override async latestVersion() { return null; }
}
class InteractiveInit extends InitCommand {
  constructor() { super(); this.caps = { ...this.caps, isTTY: true }; }
}
const init = (root: string, dry = false) => runCommand(new InitCommand(), root, [], { tools: "claude", verbose: true, "dry-run": dry });
async function initialized() {
  const root = temp();
  const r = await init(root);
  expect(r.code, r.err).toBe(0);
  mkdirSync(join(root, "specs"), { recursive: true });
  return root;
}

it("A05 reports the only failed backup on update", async () => {
  const root = await initialized();
  writeFileSync(join(root, "AGENTS.md"), "Custom text\n");
  writeFileSync(join(root, ".amby/backups"), "occupied");
  const r = await runCommand(new OfflineUpdate(), root, []);
  expect(r.code).toBe(1);
  expect(r.err).toMatch(/backups.*AGENTS.md/);
  expect(r.out).not.toContain("up to date");
  expect(read(root, "AGENTS.md")).toBe("Custom text\n");
});

it("A06 C13 reports every aborted merge in sync and both checks", async () => {
  const root = await initialized();
  const body = "### AmbyKit usage\n\na\n\n### AmbyKit usage\n\nb\n";
  writeFileSync(join(root, "AGENTS.md"), body);
  for (const r of [await runCommand(new SyncCommand(), root, []), await runCommand(new SyncCommand(), root, [], { check: true }),
    await runCommand(new CheckCommand(), root, [])]) {
    expect.soft(r.code).toBe(1);
    expect.soft(r.err + r.out).toContain("AGENTS.md");
    expect.soft(r.out).not.toMatch(/Healthy:|In sync/);
  }
  expect(read(root, "AGENTS.md")).toBe(body);
});

it("A07 maps literal double underscores and path separators to independent backups", () => {
  const root = temp();
  mkdirSync(join(root, ".custom/my"), { recursive: true });
  const files = [".custom/my__rules.md", ".custom/my/rules.md"];
  for (const rel of files) {
    const file = join(root, rel);
    writeFileSync(file, rel);
    expect(backupFileVerified(root, file, rel).ok).toBe(true);
    writeFileSync(file, "changed");
  }
  expect(listBackups(root).map(b => b.original).sort()).toEqual([...files].sort());
  for (const rel of files) expect(restoreLatestBackup(root, rel.replaceAll("/", "\\"))?.verified).toBe(true);
  for (const rel of files) expect(read(root, rel)).toBe(rel);
});

it("A07 leaves ambiguous legacy backups for manual recovery and restores unambiguous names", () => {
  const root = temp();
  const dir = join(root, ".amby/backups");
  mkdirSync(dir, { recursive: true });
  const suffix = ".2026-12-20T01-01-01-000Z.bak";
  writeFileSync(join(dir, "docs__notes.md" + suffix), "ambiguous");
  writeFileSync(join(dir, "AGENTS.md" + suffix), "known");
  expect(restoreLatestBackup(root, "docs/notes.md")).toBeNull();
  expect(existsSync(join(root, "docs"))).toBe(false);
  expect(read(dir, "docs__notes.md" + suffix)).toBe("ambiguous");
  expect(restoreLatestBackup(root, "AGENTS.md")?.verified).toBe(true);
  expect(read(root, "AGENTS.md")).toBe("known");
});

it("C03 keeps user backups out of the checkout and requires explicit scoped restore", async () => {
  const home = temp();
  vi.mocked(homedir).mockReturnValue(home);
  const root = await initialized();
  const path = ".copilot/mcp-config.json";
  mkdirSync(join(home, ".copilot"));
  const original = '{"mcpServers":{"mine":{"command":"local"}}}';
  writeFileSync(join(home, path), original);
  const before = hashTree(root);
  const result = applyFiles(root, [{ scope: "user", path, merge: "json", contents: '{"mcpServers":{"ambykit":{"command":"ambykit"}}}' }], { includeUser: true, dryRun: false });
  expect(result.written).toEqual([path]);
  expect(hashTree(root)).toBe(before);
  expect(read(home, path)).not.toBe(original);
  expect((await runCommand(new RestoreCommand(), root, [path])).code).toBe(1);
  expect((await runCommand(new RestoreCommand(), root, [], { user: true })).out).toContain(path);
  expect((await runCommand(new RestoreCommand(), root, [path], { user: true, "dry-run": true })).code).toBe(0);
  expect(read(home, path)).not.toBe(original);
  expect((await runCommand(new RestoreCommand(), root, [path], { user: true })).code).toBe(0);
  expect(read(home, path)).toBe(original);
  expect(existsSync(join(root, path))).toBe(false);
});

it("A14 rejects empty tool selections before creating a project", async () => {
  const root = temp();
  for (const args of [["--tools=", "codex"], ["--tools=,"], ["--tools=  "]]) {
    const { positionals, flags } = parseArgs(args);
    const before = hashTree(root);
    expect((await runCommand(new InitCommand(), root, positionals, flags)).code).toBe(1);
    expect(hashTree(root)).toBe(before);
  }
});

it("A15 accepting the interactive defaults retains configured aliases", async () => {
  const root = temp();
  const tools = ["claude", "pi"];
  expect((await runCommand(new InitCommand(), root, [], { tools: tools.join(",") })).code).toBe(0);
  expect((await runCommand(new InteractiveInit(), root, [])).code).toBe(0);
  expect(JSON.parse(read(root, ".amby/config.json")).tools).toEqual(tools);
});

it("A32 fresh init creates a project that update can refresh", async () => {
  const root = temp();
  expect((await init(root)).code).toBe(0);
  expect(existsSync(join(root, "specs"))).toBe(true);
  writeFileSync(join(root, "AGENTS.md"), "drift");
  expect((await runCommand(new OfflineUpdate(), root, [])).code).toBe(0);
  expect(read(root, "AGENTS.md")).toContain("AmbyKit usage");
});

it("A33 dry init predicts emitted roles without writing", async () => {
  const root = temp();
  const before = hashTree(root);
  const preview = await init(root, true);
  expect(hashTree(root)).toBe(before);
  const actual = await init(root);
  expect(preview.out.match(/would change\s+(\d+)/)?.[1]).toBe(actual.out.match(/created\s+(\d+)/)?.[1]);
});
