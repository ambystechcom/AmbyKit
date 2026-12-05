import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { migrateProject } from "../../src/core/migrate/run.js";

/**
 * 034:FR-005 — the release branch carries this repository's own specs already migrated to format v2 (030 T095): every
 * spec.md and tasks.md declares `format: 2`, and a dry-run migrate has nothing to convert and nothing to skip. Read-only.
 */
const root = resolve(import.meta.dirname, "..", "..");
const features = readdirSync(join(root, "specs")).filter((f) => /^\d{3}-/.test(f) && existsSync(join(root, "specs", f, "spec.md")));
const isV2 = (text: string): boolean => /^---\r?\n(?:.*\r?\n)*?format:\s*2\s*\r?\n/.test(text);

describe("own specs on format v2 (034, US-3)", () => {
  it("034:FR-005: every spec.md and tasks.md of this repository declares format 2", () => {
    expect(features.length).toBeGreaterThan(30);
    const v1 = features.flatMap((f) =>
      ["spec.md", "tasks.md"].filter((file) => {
        const p = join(root, "specs", f, file);
        return existsSync(p) && !isV2(readFileSync(p, "utf8"));
      }).map((file) => `${f}/${file}`),
    );
    expect(v1).toEqual([]);
  });

  it("034:FR-005: a dry-run migrate of this repository has nothing to convert and skips nothing", () => {
    const r = migrateProject(root, { dryRun: true });
    expect(r.counts.converted).toBe(0);
    expect(r.counts.skipped).toBe(0);
    expect(r.counts.unchanged).toBeGreaterThan(60);
  });
});
