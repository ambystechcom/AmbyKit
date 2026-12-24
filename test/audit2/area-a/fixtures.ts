import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const temp = () => mkdtempSync(join(tmpdir(), "ambykit-round2-"));
export const feature = "001-alpha";
export const tasks = "## Phase 1 — Main\n- [ ] [T001] [US1] Work (src/a.ts)\n- [ ] [T002] [US1] More (src/b.ts)\n\n**Verify:** run checks\n";
export const read = (root: string, file: string) => readFileSync(join(root, file), "utf8");

export function ready(config: Record<string, unknown> = {}) {
  const root = temp();
  mkdirSync(join(root, ".amby"));
  writeFileSync(join(root, ".amby/config.json"), JSON.stringify({ tools: ["claude"], ...config }));
  for (const dir of [feature, "002-beta"]) {
    const base = join(root, "specs", dir);
    mkdirSync(base, { recursive: true });
    writeFileSync(join(base, "spec.md"), "---\nfeature: " + dir + "\ntitle: Demo\nstatus: ready\n---\n# Spec\n\n### US-1 — Test (priority: P1)\n- **status:** ready\n");
    writeFileSync(join(base, "plan.md"), "# Plan\n");
    writeFileSync(join(base, "tasks.md"), tasks);
  }
  return root;
}
