import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path/posix";
import { hasGeneratedNotice } from "../emitters/base-emitter.js";
import { getTarget, type TargetSource } from "../emitters/index.js";
import { loadCommandSpecs } from "./command-spec.js";
import { safeDestination } from "./path-guard.js";
import type { AmbyConfig } from "./types.js";

/** Where the Antigravity targets wrote phase commands before feature 018 (workflows, retired 2026-10-19). */
export const LEGACY_WORKFLOW_DIR = join(".agents", "workflows");

/**
 * List stale Antigravity workflows (feature 018, FR-005/FR-006). Only known project-relative
 * `.agents/workflows/amby.<phase>.md` paths with a generated notice on the first body line qualify.
 * Other workflows, quoted notices, migration backups and non-Antigravity projects are ignored.
 */
export function legacyWorkflowFiles(root: string, config: AmbyConfig, registry?: TargetSource): string[] {
  // Looked up through the plugin registry when there is one (feature 036, FR-003): once Antigravity is a plugin, a
  // built-in-only lookup would stop seeing it and its stale workflows would go unreported.
  const antigravity = config.tools.some((id) => {
    const toolId = getTarget(id, registry)?.emitter.toolId;
    return toolId === "antigravity" || toolId === "antigravity-cli";
  });
  if (!antigravity) return [];
  const out: string[] = [];
  for (const spec of loadCommandSpecs()) {
    const rel = join(LEGACY_WORKFLOW_DIR, `${spec.name}.md`);
    const abs = safeDestination(root, rel);
    if (!existsSync(abs)) continue;
    try {
      if (hasGeneratedNotice(readFileSync(abs, "utf8"))) out.push(rel);
    } catch {
      // unreadable: leave it alone
    }
  }
  return out;
}
