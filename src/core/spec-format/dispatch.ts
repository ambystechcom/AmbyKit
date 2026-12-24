// The per-file reader dispatcher (030:FR-021, 026:D-9). Every reader of a spec.md or tasks.md goes through here, so
// history readers (burndown blobs, `git show <branch>:…`) see the right format per revision. Format is decided from the
// content of each file, never from the project.
import { parseStories, parseTasks } from "../dashboard.js";
import { parsePhases } from "../markers.js";
import { detectSpecFormat, detectTasksFormat } from "./detect.js";
import { LEGACY_REFUSED_KIND, activeTally, legacyRefusedMessage, refuseLegacy } from "./legacy.js";
import type { Format, FormatIssue, ReadCtx, SpecRead, TasksRead } from "./model.js";
import { readFrontmatter } from "./frontmatter.js";
import { readSpecMeta } from "./meta.js";
import { readSpecV2 } from "./read-spec.js";
import { readTasksV2 } from "./read-tasks.js";

/** Whether 1.x files are refused: the `LEGACY_READING` switch, or the setting a test injects (035:FR-002). Never the version. */
function refusesLegacy(ctx: ReadCtx | undefined): boolean {
  return refuseLegacy(ctx?.legacyReading);
}

/** Record the format of a read file, when the caller named it, in the explicit or the running command's tally. */
function tally(ctx: ReadCtx | undefined, format: Format): void {
  if (!ctx?.file) return;
  (ctx.tally ?? activeTally())?.record(ctx.file, format);
}

const refused = (file: string): FormatIssue => ({ file, line: 1, severity: "error", kind: LEGACY_REFUSED_KIND, message: legacyRefusedMessage(file) });

/** Read a spec.md: stories, feature meta, feature-level depends-on and the issues found. */
export function readSpec(feature: string, text: string, ctx?: ReadCtx): SpecRead {
  const file = ctx?.file ?? "spec.md";
  const issues: FormatIssue[] = [];
  const fm = readFrontmatter(text, file, issues);
  const detected = detectSpecFormat(text, fm);
  if (detected.format === 2) {
    const v2 = readSpecV2(feature, text, file, detected.marker, fm, issues);
    tally(ctx, 2);
    return v2;
  }
  tally(ctx, 1);
  if (refusesLegacy(ctx)) return { format: 1, stories: [], meta: {}, dependsOn: [], issues: [refused(ctx?.file ?? "spec.md")] };
  return { format: 1, stories: parseStories(text, feature), meta: readSpecMeta(text, fm.data), dependsOn: [], issues };
}

/** Read a tasks.md: task lines, phase Verify data and the issues found. */
export function readTasks(text: string, ctx?: ReadCtx): TasksRead {
  const file = ctx?.file ?? "tasks.md";
  const issues: FormatIssue[] = [];
  const fm = readFrontmatter(text, file, issues);
  const detected = detectTasksFormat(text, fm);
  if (detected.format === 2) {
    const v2 = readTasksV2(text, file, detected.marker, issues);
    tally(ctx, 2);
    return v2;
  }
  tally(ctx, 1);
  if (refusesLegacy(ctx)) return { format: 1, tasks: [], phases: [], issues: [refused(ctx?.file ?? "tasks.md")] };
  return { format: 1, tasks: parseTasks(text), phases: parsePhases(text), issues };
}

/**
 * The 1.x readers, forced: what the shipped parsers return whatever the file contains. `migrate` uses them to compute the
 * "before" model it must reproduce (030:FR-024); nothing else should.
 */
export function readSpecV1(feature: string, text: string): SpecRead["stories"] {
  return parseStories(text, feature);
}
export function readTasksV1(text: string): Pick<TasksRead, "tasks" | "phases"> {
  return { tasks: parseTasks(text), phases: parsePhases(text) };
}

/** Convenience for callers that only need the phases. */
export function readPhases(text: string, ctx?: ReadCtx): TasksRead["phases"] {
  return readTasks(text, ctx).phases;
}
