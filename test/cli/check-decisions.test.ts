import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AnalyzeCommand } from "../../src/cli/analyze.js";
import type { BaseCommand } from "../../src/cli/base-command.js";
import { CheckCommand } from "../../src/cli/check.js";
import { SyncCommand } from "../../src/cli/sync.js";

// Feature 038: `ambykit check` reports decision-record problems.

const SPEC = "---\nfeature: 001-demo\nstatus: ready\n---\n# Demo\n\n### US-1 — One  (priority: P1)\n\n- **status:** draft\n\n**Acceptance criteria**\n- Given a, When b, Then c.\n\n## Requirements (EARS)\n\n- FR-001  THE SYSTEM SHALL do one.\n";
const TASKS = "---\nfeature: x\n---\n\n## Phase 1\n\n- [ ] [T001] [US1] Alpha (src/a.ts)\n";
const rec = (id: string) => `---\nid: ${id}\ntitle: ${id} title\nstatus: accepted\ndate: 2026-11-16\n---\n\n# t\n`;

interface Opts {
  plan?: string;
  records?: Record<string, string>;
  index?: string;
  danglingCitation?: "error" | "warning";
}

/** A synced temp project (so `check` is otherwise healthy) with an optional plan, records and index. */
async function project(opts: Opts = {}): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), "ambykit-038-"));
  mkdirSync(join(root, ".amby"), { recursive: true });
  const config: Record<string, unknown> = { version: "0.0.0", tools: ["codex"] };
  if (opts.danglingCitation) config.decisions = { danglingCitation: opts.danglingCitation };
  writeFileSync(join(root, ".amby", "config.json"), JSON.stringify(config));
  writeFileSync(join(root, ".amby", "constitution.md"), "# Constitution\n");
  const d = join(root, "specs", "001-demo");
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "spec.md"), SPEC);
  writeFileSync(join(d, "tasks.md"), TASKS);
  if (opts.plan !== undefined) writeFileSync(join(d, "plan.md"), opts.plan);
  if (opts.records) {
    mkdirSync(join(root, ".amby", "decisions"), { recursive: true });
    for (const [id, text] of Object.entries(opts.records)) writeFileSync(join(root, ".amby", "decisions", `${id}.md`), text);
    if (opts.index !== undefined) writeFileSync(join(root, ".amby", "decisions", "README.md"), opts.index);
  }
  expect((await run(new SyncCommand(), root)).code).toBe(0);
  return root;
}

/** Run a verb in-process; warnings and errors are kept apart to check the level of each line. */
async function run(cmd: BaseCommand, cwd: string) {
  const out: string[] = [];
  const warns: string[] = [];
  const errors: string[] = [];
  const orig = [console.log, console.warn, console.error] as const;
  console.log = (...a: unknown[]) => void out.push(a.join(" "));
  console.warn = (...a: unknown[]) => void warns.push(a.join(" "));
  console.error = (...a: unknown[]) => void errors.push(a.join(" "));
  try {
    const code = await cmd.run({ cwd, positionals: [], flags: {} });
    return { code, out, warns, errors, all: [...out, ...warns, ...errors].join("\n") };
  } finally {
    [console.log, console.warn, console.error] = orig;
  }
}

const ISSUE = /\[[a-z-]+\] .*/;
/** The `[kind] message` decision lines of a run, by level. */
function issues(r: { warns: string[]; errors: string[] }) {
  const pick = (lines: string[]) => lines.map((l) => ISSUE.exec(l)?.[0]).filter((x): x is string => x !== undefined).sort();
  return { warning: pick(r.warns), error: pick(r.errors) };
}

describe("ambykit check — decision records (feature 038)", () => {
  it("038:FR-001 038:FR-004: a dangling citation prints one line naming it and its source, and exits 1", async () => {
    const r = await run(new CheckCommand(), await project({ plan: "We follow ADR-007 here.\n" }));
    expect(r.code).toBe(1);
    const lines = r.errors.filter((l) => l.includes("[dangling-citation]"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("ADR-007");
    expect(lines[0]).toContain("specs/001-demo/plan.md");
    expect(r.all).not.toContain("Healthy");
  });

  it('038:FR-002: with decisions.danglingCitation "warning" the line is a warning and check exits 0', async () => {
    const r = await run(new CheckCommand(), await project({ plan: "We follow ADR-007 here.\n", danglingCitation: "warning" }));
    expect(r.code).toBe(0);
    expect(r.warns.filter((l) => l.includes("[dangling-citation]"))).toHaveLength(1);
    expect(r.errors.join("\n")).not.toContain("[dangling-citation]");
    expect(r.all).toContain("Healthy");
  });

  it("038:FR-003: a record missing from the index is one warning and leaves the exit status at 0", async () => {
    const r = await run(new CheckCommand(), await project({ plan: "See ADR-001.\n", records: { "ADR-001": rec("ADR-001") }, index: "# Decisions\n" }));
    expect(r.code).toBe(0);
    const lines = r.warns.filter((l) => l.includes("[index-drift]"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("ADR-001");
    expect(r.errors).toEqual([]);
    expect(r.all).toContain("Healthy");
  });

  it("038:FR-001 038:FR-004: a dangling citation and a missing index row print one line each; exit 1", async () => {
    const r = await run(new CheckCommand(), await project({ plan: "See ADR-001 and ADR-007.\n", records: { "ADR-001": rec("ADR-001") }, index: "" }));
    expect(r.code).toBe(1);
    expect(issues(r).error).toHaveLength(1);
    expect(issues(r).error[0]).toContain("[dangling-citation]");
    expect(issues(r).warning).toHaveLength(1);
    expect(issues(r).warning[0]).toContain("[index-drift]");
  });

  it("038:FR-004: an unparsable record is an error line and fails check", async () => {
    const r = await run(new CheckCommand(), await project({ records: { "ADR-001": "not a record\n" }, index: "| ADR-001 |\n" }));
    expect(r.code).toBe(1);
    expect(r.errors.filter((l) => l.includes("[invalid-record]"))).toHaveLength(1);
  });

  it("038:FR-005: no records and no citations leave the output unchanged", async () => {
    const plain = await run(new CheckCommand(), await project());
    const withPlan = await run(new CheckCommand(), await project({ plan: "No decisions cited here.\n" }));
    expect(plain.code).toBe(0);
    expect(plain.all).toContain("Healthy");
    expect(issues(plain)).toEqual({ warning: [], error: [] });
    expect(withPlan.code).toBe(0);
    expect(withPlan.all).toBe(plain.all);
  });

  // a plain `it` with a loop, not `it.each`: `ambykit trace` does not read `.each` titles
  it("038:FR-006: analyze and check list the same decision issues at the same levels (danglingCitation absent and warning)", async () => {
    for (const level of [undefined, "warning"] as const) {
      const root = await project({
        plan: "See ADR-001 and ADR-007.\n",
        records: { "ADR-001": rec("ADR-001"), "ADR-002": rec("ADR-002") },
        index: "| ADR-001 | t | accepted |\n",
        danglingCitation: level,
      });
      const fromAnalyze = issues(await run(new AnalyzeCommand(), root));
      const fromCheck = issues(await run(new CheckCommand(), root));
      expect(fromCheck.warning.length + fromCheck.error.length, `danglingCitation ${level}`).toBe(2);
      expect(fromCheck, `danglingCitation ${level}`).toEqual(fromAnalyze);
    }
  });
});
