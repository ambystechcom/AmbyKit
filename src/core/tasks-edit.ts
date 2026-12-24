import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalStoryId, featureRefOf } from "./dashboard.js";
import { readSpec, readTasks } from "./spec-format/dispatch.js";
import { setStoryStatus as writeStoryStatus } from "./spec-format/write.js";
import { releaseTaskClaims } from "./fleet/claims.js";
import { withLock, writeFileAtomic } from "./fleet/lock.js";
import { matchFeature } from "./feature-match.js";
import { featureIds } from "./worktree.js";

/**
 * Validated one-line edits to `tasks.md` and `spec.md` (feature 025, US-2). Each edit reads the file under
 * a per-file lock, changes exactly one line in place, re-parses the result with the same parsers every
 * other tool uses, and only then writes it atomically — so no call can leave a file existing tooling cannot
 * read (SC-002), and writers in one checkout never lose each other's lines (FR-005). Across lane worktrees
 * the existing check-off merge unions the ticks.
 */

export const STORY_STATUSES = ["draft", "ready", "in-progress", "blocked", "done"] as const;
export type StoryStatus = (typeof STORY_STATUSES)[number];

export type EditResult<T> = ({ ok: true } & T) | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** The feature directory for a number (`025`) or name, among this checkout's `specs/`. */
export function featureDirOf(root: string, ref: string): string | null {
  const features = featureIds(root).map((dir) => ({ dir, ref: featureRefOf(dir) }));
  return matchFeature(ref, features)?.dir ?? null;
}

function editFeature(root: string, ref: string): string | { ok: false; error: string } {
  try {
    return featureDirOf(root, ref) ?? fail(`feature '${ref}' not found`);
  } catch (err) {
    return fail((err as Error).message);
  }
}

/** Keep the file's line endings: split on `\n`, remember whether it was CRLF. */
function lines(text: string): { rows: string[]; eol: string } {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  return { rows: text.split(/\r?\n/), eol };
}

export interface TickResult {
  ticked: string;
  feature: string;
}

/**
 * Check off one task: flips `[ ]` to `[x]` on that task's line and nothing else. Unknown and already-checked
 * tasks are refused (FR-003). Once the write has landed, the task's file claims are released in the feature's
 * unfinished runs (FR-015); that never fails the tick.
 */
export function tickTask(root: string, featureRef: string, taskId: string): EditResult<TickResult> {
  const feature = editFeature(root, featureRef);
  if (typeof feature !== "string") return feature;
  const file = join(root, "specs", feature, "tasks.md");
  if (!existsSync(file)) return fail(`${feature} has no tasks.md`);
  const id = taskId.trim().toUpperCase();

  const locked = withLock(root, `tasks-${feature}`, (): EditResult<TickResult> => {
    const text = readFileSync(file, "utf8");
    const read = readTasks(text);
    const issue = read.issues.find((i) => i.severity === "error");
    if (issue) return fail(`tasks.md:${issue.line}: ${issue.message}`);
    const before = read.tasks;
    const target = before.find((t) => t.id === id);
    if (!target) return fail(`task '${taskId}' not found in ${feature}${before.length ? `; it has ${before[0]!.id}..${before[before.length - 1]!.id}` : ""}`);
    if (target.done) return fail(`task ${id} is already checked`);

    const { rows, eol } = lines(text);
    const re = new RegExp(`^(\\s*-\\s*\\[)[ ](\\]\\s*\\[${id}\\])`);
    const at = rows.findIndex((r) => re.test(r));
    if (at < 0) return fail(`task ${id} has no editable checkbox line`);
    rows[at] = rows[at]!.replace(re, "$1x$2");
    const next = rows.join(eol);

    // Re-parse: the target is now checked and every other task reads exactly as before (SC-002).
    const after = readTasks(next).tasks;
    const same =
      after.length === before.length &&
      after.every((t, i) => (t.id === id ? t.done && JSON.stringify({ ...t, done: false }) === JSON.stringify(before[i]) : JSON.stringify(t) === JSON.stringify(before[i])));
    if (!same) return fail(`refused: ticking ${id} would change how ${feature}/tasks.md parses`);

    writeFileAtomic(file, next);
    releaseTaskClaims(root, feature, id);
    return { ok: true, ticked: id, feature };
  });
  return locked.ok ? locked.value : fail(locked.warning);
}

export interface StatusResult {
  story: string;
  status: StoryStatus;
  feature: string;
}

/**
 * Set one story's status; only that story's status value changes (FR-004). A 1.x spec changes its `**status:**` bullet; a v2
 * spec (feature 030) changes the status in its frontmatter through the writer. The signature and the result shape are the same.
 */
export function setStoryStatus(root: string, featureRef: string, storyRef: string, status: string): EditResult<StatusResult> {
  if (!(STORY_STATUSES as readonly string[]).includes(status)) {
    return fail(`invalid status '${status}'; allowed: ${STORY_STATUSES.join(", ")}`);
  }
  const feature = editFeature(root, featureRef);
  if (typeof feature !== "string") return feature;
  const file = join(root, "specs", feature, "spec.md");
  if (!existsSync(file)) return fail(`${feature} has no spec.md`);
  const wanted = canonicalStoryId(storyRef.includes(":") ? storyRef.slice(storyRef.lastIndexOf(":") + 1) : storyRef);

  const locked = withLock(root, `spec-${feature}`, (): EditResult<StatusResult> => {
    const text = readFileSync(file, "utf8");
    const read = readSpec(feature, text);
    const issue = read.issues.find((i) => i.severity === "error");
    if (issue) return fail(`spec.md:${issue.line}: ${issue.message}`);
    const before = read.stories;
    const target = before.find((s) => s.id === wanted);
    if (!target) return fail(`story '${storyRef}' not found in ${feature}${before.length ? `; stories: ${before.map((s) => s.displayId).join(", ")}` : ""}`);

    // The MCP status operation requires an existing bullet in a legacy spec.
    if (read.format === 1 && !target.status) return fail(`story ${target.displayId} has no **status:** line to change`);
    const out = writeStoryStatus(text, feature, target.displayId, status);
    if (!out.ok) return fail(out.error);
    writeFileAtomic(file, out.text);
    return { ok: true, story: target.displayId, status: status as StoryStatus, feature };
  });
  return locked.ok ? locked.value : fail(locked.warning);
}
