import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ParseIssue } from "./overview-types.js";
import { fencedLines } from "./markdown.js";
import { normalizePath } from "./lanes.js";
import { parseMarkers, phaseNumber } from "./markers.js";
import { readSpec, readTasks } from "./spec-format/dispatch.js";

export interface StoryProgress {
  id: string; // feature-local canonical, e.g. "US1" (NOT globally unique — restarts per feature)
  displayId: string; // as written, e.g. "US-1"
  featureRef: string; // short, unique feature ref, e.g. "001"
  key: string; // globally-unique: `${featureRef}:${id}`, e.g. "001:US1"
  title: string;
  priority: string; // "P1" | ""
  status: string; // draft|ready|in-progress|blocked|done|""
  dependsOn: string[];
  blockedBy: string[];
  feature: string;
  tasksTotal: number;
  tasksDone: number;
  percent: number;
}

/** Short, unique reference for a feature dir: its leading number (e.g. "001"), else the full name. */
export function featureRefOf(feature: string): string {
  const m = /^(\d+)/.exec(feature);
  return m ? (m[1] ?? feature) : feature;
}

/** Globally-unique story key from a feature ref and a local canonical id. */
export function storyKey(featureRef: string, localId: string): string {
  return `${featureRef}:${localId}`;
}

/** Human-facing qualified id, e.g. "001:US-1". */
export function displayKey(s: StoryProgress): string {
  return `${s.featureRef}:${s.displayId}`;
}

export interface TaskLine {
  id: string; // T001
  done: boolean;
  story: string | null; // canonical US id
  description: string;
  /** N from the nearest preceding `## Phase N` heading (else the `##` ordinal; 0 before any heading). */
  phase: number;
  /** `[P]` marker present. */
  parallel: boolean;
  /** Declared file paths (normalized, lower-case, `/`-separated); empty when none or invalid. */
  paths: string[];
  /** Why `paths` is empty (feature 015): no usable path, or a glob was declared. */
  pathIssue?: "missing" | "glob";
  /** Feature 020: BLOCKED reason(s); `""` = marked blocked with no reason; absent = not blocked. */
  blocked?: string;
  /** Feature 020: DEVIATION note(s); absent = none. */
  deviation?: string;
}


const GLOB_CHARS = /[*?[\]{}]/;

/** A 1.x trailing group can mix file declarations and annotations. Keep the latter for edits and migration. */
export function legacyPathGroup(rest: string) {
  const group = /\(([^()]*)\)\s*$/.exec(rest);
  if (!group) return null;
  const items: string[] = [];
  const notes: string[] = [];
  for (const raw of (group[1] ?? "").split(",")) {
    const item = raw.replace(/`/g, "").trim();
    if (!item) continue;
    // A spaced legacy filename needs a directory before the space and a final extension (src/a b.ts).
    // An annotation after a filename (src/a.ts removed) is prose. YAML lists need no such inference.
    const looksLikePath = /\s/.test(item) ? /^[^\s/]*\/.*\.[^./\s]+$/.test(item) : /[/.]/.test(item);
    if (looksLikePath) items.push(item);
    else notes.push(raw.trim());
  }
  const ownership = declaredPaths(items);
  return ownership.pathIssue === "missing" ? null : { index: group.index, items, notes, ownership };
}

/** Paths from the trailing parenthesized group of a task line (feature 015 FR-001/002/016). */
export function parseDeclaredPaths(rest: string): { paths: string[]; pathIssue?: "missing" | "glob" } {
  return legacyPathGroup(rest)?.ownership ?? { paths: [], pathIssue: "missing" };
}

/** A structured list is already tokenized. Keep spaces and commas inside individual filenames. */
export function declaredPaths(items: readonly string[]): { paths: string[]; pathIssue?: "missing" | "glob" } {
  if (items.some((x) => !normalizePath(x) || /[\r\n\0]/.test(x))) return { paths: [], pathIssue: "missing" };
  if (items.some((x) => GLOB_CHARS.test(x))) return { paths: [], pathIssue: "glob" };
  const paths = Array.from(new Set(items.map(normalizePath).filter((x) => x.length > 0)));
  return paths.length > 0 ? { paths } : { paths: [], pathIssue: "missing" };
}

/** Canonicalize a story id like "US-1"/"US1"/"us 1" → "US1". */
export function canonicalStoryId(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const listValues = (raw: string): string[] =>
  raw
    .replace(/^\[|\]$/g, "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map(canonicalStoryId);

/** Parse user stories from a spec.md body. */
export function parseStories(content: string, feature: string): StoryProgress[] {
  const lines = content.split(/\r?\n/);
  const stories: StoryProgress[] = [];
  let current: StoryProgress | null = null;
  const ref = featureRefOf(feature);

  const headingRe = /^#{2,4}\s+(US-?\d+)\s*[—–-]\s*(.+?)\s*$/;

  const fenced = fencedLines(lines);
  for (const [i, line] of lines.entries()) {
    if (fenced.has(i)) continue;
    const heading = headingRe.exec(line);
    if (heading) {
      if (current) stories.push(current);
      const displayId = heading[1] ?? "";
      let title = (heading[2] ?? "").trim();
      let priority = "";
      const pri = /\(priority:\s*(P\d)\)/i.exec(title);
      if (pri) {
        priority = (pri[1] ?? "").toUpperCase();
        title = title.replace(/\s*\(priority:\s*P\d\)\s*/i, "").trim();
      }
      const localId = canonicalStoryId(displayId);
      current = {
        id: localId,
        displayId,
        featureRef: ref,
        key: storyKey(ref, localId),
        title,
        priority,
        status: "",
        dependsOn: [],
        blockedBy: [],
        feature,
        tasksTotal: 0,
        tasksDone: 0,
        percent: 0,
      };
      continue;
    }
    if (!current) continue;

    // An annotated legacy bullet still carries a status, though the writer must not remove its annotation.
    const status = /^\s*[-*]\s+\*\*status:\*\*\s*([a-z-]+)/i.exec(line);
    if (status) current.status = (status[1] ?? "").toLowerCase();
    const dep = /\*\*depends-on:\*\*\s*(.+)$/i.exec(line);
    if (dep) current.dependsOn = listValues(dep[1] ?? "");
    const blk = /\*\*blocked-by:\*\*\s*(.+)$/i.exec(line);
    if (blk) current.blockedBy = listValues(blk[1] ?? "");
    if (!current.priority) {
      const pri = /\*\*priority:\*\*\s*(P\d)/i.exec(line);
      if (pri) current.priority = (pri[1] ?? "").toUpperCase();
    }
  }
  if (current) stories.push(current);
  return stories;
}

/** Parse task checkbox lines from a tasks.md body. */
export function parseTasks(content: string): TaskLine[] {
  const lines = content.split(/\r?\n/);
  const tasks: TaskLine[] = [];
  const taskRe = /^\s*-\s*\[([ xX])\]\s*\[(T\d+)\]\s*(.*)$/;
  let phase = 0;
  let headings = 0;
  for (const line of lines) {
    const h = /^##\s+(.*)$/.exec(line);
    if (h) {
      headings += 1;
      phase = phaseNumber(h[1] ?? "", headings);
      continue;
    }
    const m = taskRe.exec(line);
    if (!m) continue;
    const done = (m[1] ?? "").toLowerCase() === "x";
    const id = m[2] ?? "";
    const { body: rest, blocked, deviation } = parseMarkers(m[3] ?? "");
    const storyTag = /\[(US-?\d+)\]/i.exec(rest);
    tasks.push({
      id,
      done,
      story: storyTag ? canonicalStoryId(storyTag[1] ?? "") : null,
      description: rest.replace(/^\s*(\[P\]\s*)?(\[US-?\d+\]\s*)?/i, "").trim(),
      phase,
      parallel: /^\s*\[P\]|\]\s*\[P\]/i.test(rest),
      ...parseDeclaredPaths(rest),
      ...(blocked !== undefined ? { blocked } : {}),
      ...(deviation !== undefined ? { deviation } : {}),
    });
  }
  return tasks;
}

/** Fold task completion into each story's counts. */
export function applyTasks(stories: StoryProgress[], tasks: TaskLine[]): void {
  const byId = new Map(stories.map((s) => [s.id, s]));
  for (const t of tasks) {
    if (!t.story) continue;
    const s = byId.get(t.story);
    if (!s) continue;
    s.tasksTotal += 1;
    if (t.done) s.tasksDone += 1;
  }
  for (const s of stories) {
    s.percent = s.tasksTotal === 0 ? 0 : Math.round((s.tasksDone / s.tasksTotal) * 100);
  }
}

/**
 * Compute dashboard data for a whole project by reading specs/. A file that cannot be read is
 * skipped and recorded in `issues` (FR-014): an unreadable spec drops its feature, an unreadable
 * tasks.md leaves its stories at zero tasks.
 */
export function computeDashboard(projectRoot: string, issues: ParseIssue[] = []): StoryProgress[] {
  const specsRoot = join(projectRoot, "specs");
  if (!existsSync(specsRoot)) return [];
  const all: StoryProgress[] = [];
  const read = (feature: string, file: string): string | null => {
    try {
      return readFileSync(join(specsRoot, feature, file), "utf8");
    } catch (err) {
      const e = err as { code?: string; message?: string };
      const reason = e.code === "EISDIR" ? "is a directory, not a file" : (e.message ?? String(err)).split("\n")[0]!;
      issues.push({ file: `specs/${feature}/${file}`, reason });
      return null;
    }
  };
  for (const entry of readdirSync(specsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(specsRoot, entry.name);
    if (!existsSync(join(dir, "spec.md"))) continue;
    const spec = read(entry.name, "spec.md");
    if (spec === null) continue;
    const stories = readSpec(entry.name, spec, { file: `specs/${entry.name}/spec.md` }).stories;
    const tasksBody = existsSync(join(dir, "tasks.md")) ? read(entry.name, "tasks.md") : null;
    applyTasks(stories, tasksBody === null ? [] : readTasks(tasksBody, { file: `specs/${entry.name}/tasks.md` }).tasks);
    all.push(...stories);
  }
  return all;
}
