import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AnalyzeCommand } from "../../src/cli/analyze.js";

// Feature 037: the CLI side of the configurable dangling-citation severity.

const SPEC = "---\nfeature: 001-demo\nstatus: ready\n---\n# Demo\n\n### US-1 — One  (priority: P1)\n\n- **status:** draft\n\n**Acceptance criteria**\n- Given a, When b, Then c.\n\n## Requirements (EARS)\n\n- FR-001  THE SYSTEM SHALL do one.\n";
const TASKS = "---\nfeature: x\n---\n\n## Phase 1\n\n- [ ] [T001] [US1] Alpha (src/a.ts)\n";

/** A temp project whose plan cites ADR-007, which has no record. */
function project(danglingCitation?: string): string {
  const root = mkdtempSync(join(tmpdir(), "ambykit-037-"));
  mkdirSync(join(root, ".amby"), { recursive: true });
  const config: Record<string, unknown> = { version: "0.0.0", tools: [] };
  if (danglingCitation !== undefined) config.decisions = { danglingCitation };
  writeFileSync(join(root, ".amby", "config.json"), JSON.stringify(config));
  const d = join(root, "specs", "001-demo");
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "spec.md"), SPEC);
  writeFileSync(join(d, "tasks.md"), TASKS);
  writeFileSync(join(d, "plan.md"), "We follow ADR-007 here.\n");
  return root;
}

type Cmd = { run(ctx: { cwd: string; positionals: string[]; flags: Record<string, string | boolean> }): Promise<number> };

async function analyze(cwd: string, flags: Record<string, string | boolean> = {}) {
  const out: string[] = [];
  const warns: string[] = [];
  const errors: string[] = [];
  const orig = [console.log, console.warn, console.error];
  console.log = (...a: unknown[]) => void out.push(a.join(" "));
  console.warn = (...a: unknown[]) => void (warns.push(a.join(" ")), out.push(a.join(" ")));
  console.error = (...a: unknown[]) => void (errors.push(a.join(" ")), out.push(a.join(" ")));
  try {
    const code = await (new AnalyzeCommand() as Cmd).run({ cwd, positionals: [], flags });
    return { code, out: out.join("\n"), warns: warns.join("\n"), errors: errors.join("\n") };
  } finally {
    [console.log, console.warn, console.error] = orig as [typeof console.log, typeof console.warn, typeof console.error];
  }
}

/** Every key path of a JSON value (array items collapsed), to compare report shapes. */
function keyPaths(v: unknown, prefix = ""): string[] {
  if (Array.isArray(v)) return v.flatMap((x) => keyPaths(x, `${prefix}[]`));
  if (v && typeof v === "object") {
    return Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => [`${prefix}.${k}`, ...keyPaths(x, `${prefix}.${k}`)]);
  }
  return [];
}

describe("ambykit analyze — dangling-citation severity (feature 037)", () => {
  it('with "warning" the citation is printed as a warning and exit is 0 (037:FR-001, SC-001)', async () => {
    const r = await analyze(project("warning"));
    expect(r.code).toBe(0);
    expect(r.warns).toContain("[dangling-citation]");
    expect(r.warns).toContain("ADR-007");
    expect(r.errors).not.toContain("[dangling-citation]");
  });

  it("without the key the citation is an error and exit is 1 (037:FR-002, SC-002)", async () => {
    const r = await analyze(project());
    expect(r.code).toBe(1);
    expect(r.errors).toContain("[dangling-citation]");
    expect(r.errors).toContain("ADR-007");
    expect(r.warns).not.toContain("[dangling-citation]");
  });

  it('with "error" the citation is an error and exit is 1, as before (037:FR-002)', async () => {
    const r = await analyze(project("error"));
    expect(r.code).toBe(1);
    expect(r.errors).toContain("[dangling-citation]");
  });

  it('--json carries "level": "warning" and adds no keys (037:FR-004)', async () => {
    const warned = await analyze(project("warning"), { json: true });
    const plain = await analyze(project(), { json: true });
    expect(warned.code).toBe(0);
    expect(plain.code).toBe(1);
    const wj = JSON.parse(warned.out);
    const pj = JSON.parse(plain.out);
    expect(wj.decisions.issues).toHaveLength(1);
    expect(wj.decisions.issues[0]).toMatchObject({ kind: "dangling-citation", level: "warning", ids: ["ADR-007"] });
    expect(pj.decisions.issues[0]).toMatchObject({ kind: "dangling-citation", level: "error", ids: ["ADR-007"] });
    expect(new Set(keyPaths(wj))).toEqual(new Set(keyPaths(pj)));
  });
});
