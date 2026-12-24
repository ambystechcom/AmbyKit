// Leaving dual-write (030:FR-023, audit B31). A dual-written file is v2 (it has `format: 2` and the v2 data) and still
// carries the 1.x copies beside it: story bullets and `(priority: Pn)` heading notes in spec.md, trailing `(path)` groups
// and `**Verify:**` lines in tasks.md. Running migrate without --dual-write removes those copies, but only when each one
// agrees with the v2 data (the readers' own drift warnings decide), and only when the v2 reading is unchanged afterwards.
// A file whose copies disagree is left untouched with the fix: reconcile it first. Pure: text in, text out.
import { VERIFY_LINE } from "../markers.js";
import { extractTaskGroup } from "./convert-tasks.js";
import { scanBlocks } from "../spec-format/blocks.js";
import { readSpec, readTasks } from "../spec-format/dispatch.js";
import type { FormatIssue } from "../spec-format/model.js";
import { BULLET, HEADING, fencedLines, scanSpec, scanTasks } from "./safety.js";

const PRIORITY_NOTE = /\s*\(priority:\s*P\d\)/i;
const TASK = /^\s*-\s*\[[ xX]\]\s*\[(T\d+)\]/;

export type LeaveDual =
  /** Nothing of 1.x is left: a plain v2 file. */
  | { status: "unchanged" }
  /** The 1.x copies were removed; `removed` counts them. */
  | { status: "converted"; text: string; removed: number }
  /** The copies disagree with the v2 data (or removing them would change the reading): left untouched. */
  | { status: "skipped"; reason: string; fix: string };

// A trailing parenthetical that differs from the block is prose in v2 (030 C-6), not a 1.x copy: it is neither removed nor a
// disagreement. Story bullets and Verify lines next to a block are unambiguous 1.x copies.
const DRIFT = new Set(["v1-data-disagrees", "verify-line-disagrees"]);
const drift = (issues: FormatIssue[]): FormatIssue[] => issues.filter((i) => DRIFT.has(i.kind));
const errors = (issues: FormatIssue[]): number => issues.filter((i) => i.severity === "error").length;

function frontmatterEnd(lines: string[]): number {
  return lines[0] === "---" ? lines.indexOf("---", 1) : -1;
}

function disagree(found: FormatIssue[]): LeaveDual {
  const first = found[0] as FormatIssue;
  return {
    status: "skipped",
    reason: `the 1.x and v2 copies disagree (${found.length} place${found.length === 1 ? "" : "s"}, first: line ${first.line}: ${first.message})`,
    fix: "make the 1.x lines match the v2 data (or delete them), then run migrate again",
  };
}

/** Remove the 1.x copies from a dual-written spec.md. */
export function leaveDualSpec(text: string, feature: string): LeaveDual {
  const read = readSpec(feature, text, { file: "spec.md" });
  if (read.format !== 2) return { status: "unchanged" };
  const error = read.issues.find((issue) => issue.severity === "error");
  if (error) return { status: "skipped", reason: error.message, fix: "repair the structured data before migrating" };
  const found = drift(read.issues);
  if (found.length > 0) return disagree(found);

  const eol = /\r\n/.test(text) ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const unsafe = scanSpec(text, true);
  if (unsafe) return { status: "skipped", reason: unsafe.reason, fix: unsafe.fix };
  const fenced = fencedLines(lines);
  const fmEnd = frontmatterEnd(lines);
  const out: string[] = [];
  let inStory = false;
  let removed = 0;
  let afterRun = false;
  lines.forEach((raw, i) => {
    let line = raw;
    if (i > fmEnd && !fenced.has(i)) {
      if (/^#{1,4}\s+/.test(line)) inStory = HEADING.test(line);
      if (inStory && BULLET.test(line)) {
        removed += 1;
        afterRun = true;
        return;
      }
      if (afterRun && line.trim() === "" && (out[out.length - 1] ?? "").trim() === "") {
        afterRun = false;
        return;
      }
      afterRun = false;
      if (HEADING.test(line) && PRIORITY_NOTE.test(line)) {
        line = line.replace(PRIORITY_NOTE, "").replace(/\s+$/, "");
        removed += 1;
      }
    }
    out.push(line);
  });
  if (removed === 0) return { status: "unchanged" };
  const next = out.join(eol);
  const after = readSpec(feature, next, { file: "spec.md" });
  if (errors(after.issues) > errors(read.issues) || JSON.stringify(after.stories) !== JSON.stringify(read.stories)) {
    return { status: "skipped", reason: "removing the 1.x copies would change how the file reads", fix: "report this file; it was left untouched" };
  }
  return { status: "converted", text: next, removed };
}

/** Remove the 1.x copies from a dual-written tasks.md. */
export function leaveDualTasks(text: string): LeaveDual {
  const read = readTasks(text, { file: "tasks.md" });
  if (read.format !== 2) return { status: "unchanged" };
  const error = read.issues.find((issue) => issue.severity === "error");
  if (error) return { status: "skipped", reason: error.message, fix: "repair the structured data before migrating" };
  const found = drift(read.issues);
  if (found.length > 0) return disagree(found);

  const eol = /\r\n/.test(text) ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const unsafe = scanTasks(text);
  if (unsafe) return { status: "skipped", reason: unsafe.reason, fix: unsafe.fix };
  const blockVerify = new Set(scanBlocks(text).blocks.filter((b) => b.ours && /^verify\s*:/m.test(b.src)).map((b) => b.ordinal));
  const out: string[] = [];
  const fenced = fencedLines(lines);
  const fmEnd = frontmatterEnd(lines);
  let removed = 0;
  let taskIndex = 0;
  let ordinal = 0;
  lines.forEach((line, i) => {
    if (i <= fmEnd || fenced.has(i)) return void out.push(line);
    if (/^##\s+/.test(line)) ordinal += 1;
    if (VERIFY_LINE.test(line) && blockVerify.has(ordinal)) {
      removed += 1;
      return;
    }
    const m = TASK.exec(line);
    // The reader returns tasks in line order. IDs alone are not unique across phases.
    const task = m ? read.tasks[taskIndex++] : undefined;
    if (m && task && task.id === m[1]) {
      const group = extractTaskGroup(line);
      // Remove the 1.x copy only when its declared paths match the block.
      if (
        group && group.ownership.paths.length > 0 && group.ownership.pathIssue === task.pathIssue &&
        JSON.stringify(group.ownership.paths) === JSON.stringify(task.paths)
      ) {
        out.push(...group.stripped);
        removed += 1;
        return;
      }
    }
    out.push(line);
  });
  if (removed === 0) return { status: "unchanged" };
  const next = out.join(eol);
  const after = readTasks(next, { file: "tasks.md" });
  if (
    errors(after.issues) > errors(read.issues) ||
    JSON.stringify(after.tasks) !== JSON.stringify(read.tasks) ||
    JSON.stringify(after.phases) !== JSON.stringify(read.phases)
  ) {
    return { status: "skipped", reason: "removing the 1.x copies would change how the file reads", fix: "report this file; it was left untouched" };
  }
  return { status: "converted", text: next, removed };
}
