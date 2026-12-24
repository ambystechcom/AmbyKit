import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ActivityCommand } from "../../src/cli/activity.js";
import { DirectiveCommand } from "../../src/cli/directive.js";
import { EditCommand } from "../../src/cli/edit.js";
import { FleetCommand } from "../../src/cli/fleet.js";
import { MigrateCommand } from "../../src/cli/migrate.js";
import { RunCommand } from "../../src/cli/run.js";
import { UpdateCommand } from "../../src/cli/update.js";
import { readClaims, readDirective } from "../../src/core/fleet/index.js";
import { HAS_GIT } from "../helpers/git-repo.js";
import { FakePort, fakeRegistry, preparedProject } from "../helpers/run-fakes.js";
import { hashTree, listFiles } from "../helpers/tree-hash.js";
import { runCommand } from "../helpers/run-command.js";

/**
 * Audit 2026-12-23, B03 / B35 / B38 / B39 / B40a-f / B41: `--dry-run` is a global flag that writes nothing. Every case
 * compares the whole project tree (paths and bytes, so new directories such as `.amby/locks/` count) before and after.
 */

const SPEC_V1 = "---\nfeature: 001-alpha\n---\n\n### US-1 - One  (priority: P1)\n\n- **status:** in-progress\n";
const TASKS_V1 = "## Phase 1 - Go\n\n- [ ] [T001] [US1] Write a (src/a.ts)\n- **Verify:** `npm test` — passed\n";

/** A 1.x project migrated to v2, as in the audit's B03/B34 cases. */
async function migrated(): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), "ambykit-dry-"));
  mkdirSync(join(root, ".amby"), { recursive: true });
  mkdirSync(join(root, "specs", "001-alpha"), { recursive: true });
  writeFileSync(join(root, ".amby", "config.json"), JSON.stringify({ version: "1.6.0", tools: ["codex"] }, null, 2) + "\n");
  writeFileSync(join(root, "specs", "001-alpha", "spec.md"), SPEC_V1);
  writeFileSync(join(root, "specs", "001-alpha", "tasks.md"), TASKS_V1);
  expect((await runCommand(new MigrateCommand(), root, [])).code).toBe(0);
  return root;
}

/** The audit's fleet fixture: a v2 config and feature 001-alpha with two open tasks. */
function fleetProject(): string {
  const root = mkdtempSync(join(tmpdir(), "ambykit-dryfleet-"));
  const sub = join(root, "specs", "001-alpha");
  mkdirSync(sub, { recursive: true });
  mkdirSync(join(root, ".amby"));
  writeFileSync(join(root, ".amby", "config.json"), JSON.stringify({ version: "2.0.0", tools: ["codex"] }));
  writeFileSync(join(sub, "spec.md"), "---\nfeature: 001-alpha\ntitle: Alpha\nstatus: ready\n---\n\n# Spec\n\n### US-1 — Story one  (priority: P1)\n\n- **depends-on:** []\n- **blocked-by:** []\n- **status:** ready\n");
  writeFileSync(join(sub, "plan.md"), "# Plan\n");
  writeFileSync(join(sub, "tasks.md"), "---\nfeature: 001-alpha\n---\n\n# Tasks\n\n## Phase 1 — One\n\n- [ ] [T001] [US1] Write A (src/a.ts)\n- [ ] [T002] [US1] Write B (src/b.ts)\n\n**Verify:** run the checks\n");
  return root;
}

const fleet = (root: string, args: string[], flags: Record<string, string | boolean> = {}) => runCommand(new FleetCommand(), root, args, flags);
const dry = { "dry-run": true } as const;

async function started(): Promise<string> {
  const root = fleetProject();
  expect((await fleet(root, ["start", "001"])).code).toBe(0);
  return root;
}
async function withLane(): Promise<string> {
  const root = await started();
  expect((await fleet(root, ["update", "001"], { "worker-start": "lane-1-1", assistant: "claude", tasks: "T001" })).code).toBe(0);
  return root;
}

describe("edit --dry-run (audit B03)", () => {
  it.each([
    ["status", ["status", "001", "US-1", "done"], {}],
    ["verify", ["verify", "001", "1"], { result: "failed", why: "review" }],
    ["files", ["files", "001", "T001", "src/b.ts"], {}],
  ] as const)("B03: edit %s --dry-run previews the change and leaves every file and directory unchanged", async (_verb, args, flags) => {
    const root = await migrated();
    const before = hashTree(root);
    const r = await runCommand(new EditCommand(), root, [...args], { ...flags, ...dry });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Dry run, nothing written\. Would apply: /);
    expect(hashTree(root)).toBe(before);
  });

  it("B03: a dry run refuses exactly what the real edit refuses, and still writes nothing", async () => {
    const root = await migrated();
    const before = hashTree(root);
    const r = await runCommand(new EditCommand(), root, ["status", "001", "US-9", "done"], dry);
    expect(r.code).toBe(1);
    expect(hashTree(root)).toBe(before);
  });

  it("B03 control: without --dry-run the same edit is written", async () => {
    const root = await migrated();
    expect((await runCommand(new EditCommand(), root, ["status", "001", "US-1", "done"])).code).toBe(0);
    expect(readFileSync(join(root, "specs", "001-alpha", "spec.md"), "utf8")).toMatch(/status: done/);
  });
});

describe("directive --dry-run (audit B35)", () => {
  it("B35: a dry-run pause validates the lane, writes no directive and leaves the run unchanged", async () => {
    const root = await withLane();
    const before = hashTree(root);
    const r = await runCommand(new DirectiveCommand(), root, ["001", "1-1", "pause"], dry);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Would send pause/);
    expect(readDirective(root, "001-alpha.1", "lane-1-1")).toBeNull();
    expect(hashTree(root)).toBe(before);
  });

  it("B35: an unknown lane is refused in a dry run too", async () => {
    const root = await withLane();
    expect((await runCommand(new DirectiveCommand(), root, ["001", "9-9", "pause"], dry)).code).toBe(1);
  });
});

describe("activity --dry-run (audit B38)", () => {
  it("B38: no marker and no .amby/activity directory", async () => {
    const root = fleetProject();
    const before = hashTree(root);
    const r = await runCommand(new ActivityCommand(), root, ["001"], { agent: "codex", phase: "plan", ...dry });
    expect(r.code).toBe(0);
    expect(listFiles(root).filter((p) => p.startsWith(".amby/activity/"))).toEqual([]);
    expect(hashTree(root)).toBe(before);
  });
});

class StubUpdate extends UpdateCommand {
  installs = 0;
  protected override async latestVersion(): Promise<string | null> {
    return "999.0.0";
  }
  protected override installCli(): boolean {
    this.installs += 1;
    return true;
  }
}

describe("update --dry-run (audit B39)", () => {
  it("B39: when an upgrade is available a dry run describes it and never calls the installer", async () => {
    const cmd = new StubUpdate();
    const r = await runCommand(cmd, mkdtempSync(join(tmpdir(), "ambykit-upd-")), [], dry);
    expect(r.code).toBe(0);
    expect(cmd.installs).toBe(0);
    expect(r.out).toMatch(/Would update AmbyKit .* → 999\.0\.0/);
  });

  it("B39 control (K01): without --dry-run the installer is called exactly once", async () => {
    const cmd = new StubUpdate();
    expect((await runCommand(cmd, mkdtempSync(join(tmpdir(), "ambykit-upd-")), [])).code).toBe(0);
    expect(cmd.installs).toBe(1);
  });
});

describe("fleet --dry-run previews (audit B40a-f)", () => {
  it("B40a: start previews the run id and creates nothing; a real start afterwards still works", async () => {
    const root = fleetProject();
    const before = hashTree(root);
    const r = await fleet(root, ["start", "001"], dry);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Would start 001-alpha\.1 {2}phase 1/);
    expect(hashTree(root)).toBe(before);
    expect((await fleet(root, ["start", "001"])).code).toBe(0);
  });

  it("B40b: update --phase previews the change and leaves run.json as it was", async () => {
    const root = await started();
    const before = hashTree(root);
    const r = await fleet(root, ["update", "001"], { phase: "2", ...dry });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/phase: 1 -> 2/);
    expect(hashTree(root)).toBe(before);
  });

  it("B40c: claim previews the claim; the file stays free for another worker", async () => {
    const root = await started();
    const before = hashTree(root);
    const r = await fleet(root, ["claim", "001", "T001", "src/a.ts"], { worker: "alfa", ...dry });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Would claim src\/a\.ts for T001/);
    expect(hashTree(root)).toBe(before);
    expect((await fleet(root, ["claim", "001", "T002", "src/a.ts"], { worker: "beta" })).code).toBe(0);
  });

  it("B40c: a dry-run claim still reports a real conflict (exit 1) and writes nothing", async () => {
    const root = await started();
    expect((await fleet(root, ["claim", "001", "T001", "src/a.ts"], { worker: "alfa" })).code).toBe(0);
    const before = hashTree(root);
    const r = await fleet(root, ["claim", "001", "T002", "src/a.ts"], { worker: "beta", ...dry });
    expect(r.code).toBe(1);
    expect(r.err).toContain("T001");
    expect(hashTree(root)).toBe(before);
  });

  it("B40d: release previews the freed paths; the claim stays", async () => {
    const root = await started();
    expect((await fleet(root, ["claim", "001", "T001", "src/a.ts"], { worker: "alfa" })).code).toBe(0);
    const before = hashTree(root);
    const r = await fleet(root, ["release", "001", "T001"], dry);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Would release src\/a\.ts/);
    expect(hashTree(root)).toBe(before);
    expect(Object.keys(readClaims(root, "001-alpha.1"))).toEqual(["src/a.ts"]);
  });

  it("B40e: note previews the line and appends nothing", async () => {
    const root = await started();
    const before = hashTree(root);
    const r = await fleet(root, ["note", "001", "T001", "Test", "note"], { files: "src/a.ts", ...dry });
    expect(r.code).toBe(0);
    expect(r.out).toContain("Would post: T001 | src/a.ts | Test note");
    expect(hashTree(root)).toBe(before);
  });

  it("B40f: status --rebuild previews the rebuild and leaves the damaged record as it is", async () => {
    const root = await started();
    writeFileSync(join(root, ".amby", "fleet", "001-alpha.1", "run.json"), "{");
    const before = hashTree(root);
    const r = await fleet(root, ["status", "001"], { run: "001-alpha.1", rebuild: true, ...dry });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Would rebuild 001-alpha\.1/);
    expect(hashTree(root)).toBe(before);
  });

  it("controls (K02-K04): a status query writes nothing, a real conflict fails, a valid pause is recorded", async () => {
    const root = await withLane();
    const before = hashTree(root);
    expect((await fleet(root, ["status", "001"], { json: true })).code).toBe(0);
    expect(hashTree(root)).toBe(before);
    expect((await fleet(root, ["update", "001"], { pause: true })).code).toBe(0);
    expect((await fleet(root, ["directive", "001", "lane-1-1"])).out).toBe("pause");
  });
});

describe("fleet update validates before it writes (audit B41)", () => {
  it("B41: --pause with a --done that is refused leaves the directive and the run unchanged", async () => {
    const root = await withLane();
    expect((await fleet(root, ["directive", "001", "lane-1-1"])).out).toBe("continue");
    const before = hashTree(root);
    const r = await fleet(root, ["update", "001"], { pause: true, done: true });
    expect(r.code).toBe(1);
    expect(hashTree(root)).toBe(before);
    expect((await fleet(root, ["directive", "001", "lane-1-1"])).out).toBe("continue");
  });

  it("B41: a directive aimed at an unknown lane refuses the whole update, phase change included", async () => {
    const root = await withLane();
    const before = hashTree(root);
    const r = await fleet(root, ["update", "001"], { phase: "2", stop: "9-9" });
    expect(r.code).toBe(1);
    expect(hashTree(root)).toBe(before);
  });

  it("B41: a valid combined update still writes both the directive and the run", async () => {
    const root = await withLane();
    const r = await fleet(root, ["update", "001"], { pause: true, phase: "2" });
    expect(r.code).toBe(0);
    expect(r.out).toContain("pause sent to lane-1-1");
    expect((await fleet(root, ["directive", "001", "lane-1-1"])).out).toBe("pause");
    const status = JSON.parse((await fleet(root, ["status", "001"], { json: true })).out) as { phase: number; status: string };
    expect(status).toMatchObject({ phase: 2, status: "paused" });
  });
});

describe("run --dry-run (global flag contract)", () => {
  it("run approve/reject and fleet control refuse --dry-run and write nothing", async () => {
    const root = await started();
    const before = hashTree(root);
    for (const args of [["approve", "001-alpha.1"], ["reject", "001-alpha.1"], ["pause", "fleet-1"]]) {
      const r = await runCommand(new RunCommand(), root, args, dry);
      expect(r.code).toBe(1);
      expect(r.err).toMatch(/cannot be previewed with --dry-run/);
    }
    expect(hashTree(root)).toBe(before);
  });

  it("run <feature> --yes --dry-run with no prepared lanes prepares nothing and launches nothing", async () => {
    const root = fleetProject();
    const before = hashTree(root);
    const r = await runCommand(new RunCommand(), root, ["001"], { yes: true, ...dry });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Dry run, nothing written or launched/);
    expect(hashTree(root)).toBe(before);
  });
});

describe.skipIf(!HAS_GIT)("run --dry-run with prepared lanes", () => {
  it("run <feature> --yes --dry-run prints the plan, launches no runner and writes nothing", async () => {
    const p = await preparedProject("028-ambykit-run");
    let launched = 0;
    class Spy extends RunCommand {
      protected override async launch(): Promise<number> {
        launched += 1;
        return 0;
      }
    }
    const port = new FakePort();
    const before = hashTree(p.root);
    const r = await runCommand(new Spy({ registry: fakeRegistry(), port }), p.root, ["028-ambykit-run"], { yes: true, ...dry });
    expect(r.code).toBe(0);
    expect(r.out).toContain("Run plan for 028-ambykit-run");
    expect(r.out).toContain("Dry run: nothing written and nothing launched.");
    expect(launched).toBe(0);
    expect(port.starts).toHaveLength(0);
    expect(hashTree(p.root)).toBe(before);
  });
});
