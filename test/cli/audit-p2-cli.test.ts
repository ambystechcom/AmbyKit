import { EventEmitter } from "node:events";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EditCommand } from "../../src/cli/edit.js";
import { detectTools, InitCommand, nextSteps } from "../../src/cli/init.js";
import { parseArgs } from "../../src/cli/main.js";
import { RestoreCommand } from "../../src/cli/restore.js";
import { SyncCommand } from "../../src/cli/sync.js";
import { createNodeProcessPort, nodeProcessPort, type TreeKill } from "../../src/cli/run-process.js";
import { hashTree, listFiles } from "../helpers/tree-hash.js";
import { runCommand } from "../helpers/run-command.js";

/** Audit 2026-12-23, P2 and P3 CLI findings: B05, B08, B12, B33, B34, B36, B37. */

const tmp = (tag: string): string => mkdtempSync(join(tmpdir(), `ambykit-audit-${tag}-`));
const TWINS = join(import.meta.dirname, "..", "fixtures", "spec-format-twins");
const FAKE = join(import.meta.dirname, "..", "fixtures", "fake-runner.mjs");

describe("sync --check covers the artifact templates (B05)", () => {
  it("B05: a missing template makes the check fail and names it, until sync restores it", async () => {
    const root = tmp("b05");
    expect((await runCommand(new InitCommand(), root, [], { tools: "codex", yes: true })).code).toBe(0);
    expect((await runCommand(new SyncCommand(), root, [], { check: true })).code).toBe(0);
    rmSync(join(root, ".amby", "templates", "spec.md"));
    const before = hashTree(root);
    const r = await runCommand(new SyncCommand(), root, [], { check: true });
    expect(r.code).toBe(1);
    expect(r.out + r.err).toContain(".amby/templates/spec.md");
    expect(hashTree(root)).toBe(before); // the check writes nothing
    expect((await runCommand(new SyncCommand(), root, [])).code).toBe(0);
    expect(existsSync(join(root, ".amby", "templates", "spec.md"))).toBe(true);
    expect((await runCommand(new SyncCommand(), root, [], { check: true })).code).toBe(0);
  });
});

describe("restore fails when there is nothing to restore (B12)", () => {
  const project = (): string => {
    const root = tmp("b12");
    mkdirSync(join(root, ".amby"), { recursive: true });
    writeFileSync(join(root, ".amby", "config.json"), JSON.stringify({ version: "2.0.0", tools: [] }));
    return root;
  };

  it("B12: restore <file> with no backup directory exits 1 and creates nothing", async () => {
    const root = project();
    expect(existsSync(join(root, ".amby", "backups"))).toBe(false);
    const before = hashTree(root);
    const r = await runCommand(new RestoreCommand(), root, ["AGENTS.md"]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("No backup found for 'AGENTS.md'");
    expect(hashTree(root)).toBe(before);
  });

  it("B12 control: listing with no backups is still a success, and a real restore writes the backup's bytes", async () => {
    const root = project();
    expect((await runCommand(new RestoreCommand(), root, [])).code).toBe(0);
    writeFileSync(join(root, "AGENTS.md"), "# mine\n\nhand-written\n");
    expect((await runCommand(new InitCommand(), root, [], { tools: "codex", yes: true })).code).toBe(0);
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).not.toBe("# mine\n\nhand-written\n");
    const r = await runCommand(new RestoreCommand(), root, ["AGENTS.md"]);
    expect(r.code).toBe(0);
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toBe("# mine\n\nhand-written\n");
  });
});

describe("init --tools needs `=` (B33)", () => {
  it("B33: `init --tools codex --yes` is refused before anything is created, with the documented form", async () => {
    const root = tmp("b33");
    const { positionals, flags } = parseArgs(["--tools", "codex", "--yes"]);
    const r = await runCommand(new InitCommand(), root, positionals, flags);
    expect(r.code).toBe(1);
    expect(r.err).toContain("--tools=codex");
    expect(listFiles(root)).toEqual([]);
    expect(existsSync(join(root, "codex"))).toBe(false);
  });

  it("B33 control (C04): `init --tools=codex --yes` configures codex in the current directory", async () => {
    const root = tmp("b33c");
    const { positionals, flags } = parseArgs(["--tools=codex", "--yes"]);
    expect((await runCommand(new InitCommand(), root, positionals, flags)).code).toBe(0);
    expect(JSON.parse(readFileSync(join(root, ".amby", "config.json"), "utf8")).tools).toEqual(["codex"]);
  });
});

describe("edit verify takes a whole phase number (B34)", () => {
  const project = (): string => {
    const dir = tmp("b34");
    mkdirSync(join(dir, ".amby"), { recursive: true });
    writeFileSync(join(dir, ".amby", "config.json"), JSON.stringify({ version: "0.0.0", tools: [] }));
    cpSync(join(TWINS, "v2", "specs"), join(dir, "specs"), { recursive: true });
    return dir;
  };
  const tasks = (dir: string): string => readFileSync(join(dir, "specs", "001-twin", "tasks.md"), "utf8");

  it.each(["1.5", "1a", "0", "-1", "phase-1.5", "1,2"])("B34: phase %s is refused and tasks.md is unchanged", async (arg) => {
    const dir = project();
    expect((await runCommand(new EditCommand(), dir, ["verify", "001", "1"], { result: "passed" })).code).toBe(0);
    const before = tasks(dir);
    const r = await runCommand(new EditCommand(), dir, ["verify", "001", arg], { result: "failed", why: "review" });
    expect(r.code).not.toBe(0);
    expect(tasks(dir)).toBe(before);
  });

  it("B34 control (C05): phase 1 and phase-1 still update phase 1", async () => {
    const dir = project();
    expect((await runCommand(new EditCommand(), dir, ["verify", "001", "1"], { result: "failed", why: "review" })).code).toBe(0);
    expect(tasks(dir)).toContain("review");
    expect((await runCommand(new EditCommand(), dir, ["verify", "001", "phase-1"], { result: "passed" })).code).toBe(0);
  });
});

describe("the next step fits what the target can do (B37)", () => {
  it("B37: a Cursor CLI-only project is not told to run /amby.* commands", async () => {
    const root = tmp("b37");
    const r = await runCommand(new InitCommand(), root, [], { tools: "cursor-cli", yes: true });
    expect(r.code).toBe(0);
    expect(existsSync(join(root, ".cursor", "commands"))).toBe(false);
    expect(r.out).not.toMatch(/Next: run \/amby\./);
    expect(r.out).toContain("rules-only");
    expect(r.out).toContain("AGENTS.md");
  });

  it("B37: targets with commands keep the command hint; a mix names the rules-only target", () => {
    expect(nextSteps(["claude"])).toEqual(["Next: run /amby.constitution then /amby.specify in your assistant."]);
    const mixed = nextSteps(["cursor", "cursor-cli"]);
    expect(mixed[0]).toContain("/amby.constitution");
    expect(mixed[1]).toContain("Cursor CLI is rules-only");
  });
});

describe("a Windows kill always ends the process (B08)", () => {
  const helper = (behave: (e: EventEmitter) => void): TreeKill => () => {
    const e = new EventEmitter();
    setTimeout(() => behave(e), 10);
    return e as unknown as ReturnType<TreeKill>;
  };
  const hung = () => {
    const dir = tmp("b08");
    const record = join(dir, "record.jsonl");
    const env = { FAKE_RUNNER: JSON.stringify({ record, hang: true }) };
    return { dir, record, env };
  };
  const waitFor = async (p: string): Promise<void> => {
    for (let i = 0; i < 100 && !existsSync(p); i++) await new Promise((r) => setTimeout(r, 50));
  };

  it.each([
    ["exits nonzero", helper((e) => e.emit("exit", 1))],
    ["cannot start", helper((e) => e.emit("error", new Error("spawn taskkill ENOENT")))],
    ["never finishes", helper(() => undefined)],
  ])("B08: when the tree-kill helper %s, the process is still ended and `exited` settles", async (_label, treeKill) => {
    const { dir, record, env } = hung();
    const port = createNodeProcessPort({ platform: "win32", treeKill, killGraceMs: 500 });
    const h = port.spawn({ exe: process.execPath, args: [FAKE], cwd: dir, env, stdin: "x" });
    await waitFor(record);
    expect(h.alive()).toBe(true);
    const started = Date.now();
    h.kill("SIGKILL");
    await h.exited;
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(h.alive()).toBe(false);
    expect(nodeProcessPort.isAlive(h.pid!)).toBe(false);
  });
});

describe("init detects the assistants a project already uses (B36)", () => {
  const cfg = (root: string): { tools: string[] } => JSON.parse(readFileSync(join(root, ".amby", "config.json"), "utf8")) as { tools: string[] };

  it("B36: a project with .cursor/rules/ is initialized for Cursor, not Claude", async () => {
    const root = tmp("b36");
    mkdirSync(join(root, ".cursor", "rules"), { recursive: true });
    writeFileSync(join(root, ".cursor", "rules", "test.mdc"), "---\nalwaysApply: true\n---\nmine\n");
    const r = await runCommand(new InitCommand(), root, [], { yes: true });
    expect(r.code).toBe(0);
    expect(cfg(root).tools).toEqual(["cursor"]);
    expect(r.out).toContain("Detected: cursor");
    expect(readFileSync(join(root, ".cursor", "rules", "test.mdc"), "utf8")).toBe("---\nalwaysApply: true\n---\nmine\n");
  });

  it("B36: with no marker, Claude Code is the default and the output says so", async () => {
    const root = tmp("b36d");
    const r = await runCommand(new InitCommand(), root, [], { yes: true });
    expect(r.code).toBe(0);
    expect(cfg(root).tools).toEqual(["claude"]);
    expect(r.out).toContain("No assistant detected; using the default, claude");
    expect(r.out).toContain("--tools=cursor");
  });

  it("B36: each documented marker selects its target; shared paths select nothing", () => {
    const has = (...paths: string[]) => (p: string) => paths.some((x) => p.replace(/\\/g, "/").endsWith(x));
    expect(detectTools("/p", has("/.claude"))).toEqual(["claude"]);
    expect(detectTools("/p", has("/.github/copilot-instructions.md"))).toEqual(["copilot"]);
    expect(detectTools("/p", has("/opencode.json", "/.windsurf"))).toEqual(["opencode", "windsurf"]);
    expect(detectTools("/p", has("/.gemini", "/.kiro"))).toEqual(["gemini", "kiro"]);
    expect(detectTools("/p", has("/.agents", "/.github", "/AGENTS.md"))).toEqual([]);
  });

  it("B36 control: an explicit --tools wins over detection", async () => {
    const root = tmp("b36c");
    mkdirSync(join(root, ".cursor"), { recursive: true });
    expect((await runCommand(new InitCommand(), root, [], { tools: "codex", yes: true })).code).toBe(0);
    expect(cfg(root).tools).toEqual(["codex"]);
  });
});
