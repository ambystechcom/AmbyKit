import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readSpec, readTasks } from "../spec-format/dispatch.js";
import type { FlowInput } from "./run-flow.js";

/**
 * Read a feature's artifacts into the pure `FlowInput` (feature 019). The only file access of the run-flow
 * family besides 025's store; `run-flow.ts` itself stays pure. `root` is the checkout whose `specs/` is read.
 */
export function readFlowInput(root: string, feature: string): FlowInput {
  const dir = join(root, "specs", feature);
  const specFile = join(dir, "spec.md");
  let formatError: string | undefined;
  let specStatus: string | null = null;
  if (existsSync(specFile)) {
    const spec = readSpec(feature, readFileSync(specFile, "utf8"), { file: `specs/${feature}/spec.md` });
    const issue = spec.issues.find((i) => i.severity === "error");
    if (issue) formatError = `${issue.file}:${issue.line}: ${issue.message}`;
    const status = spec.meta.status;
    specStatus = typeof status === "string" && status.trim() !== "" ? status.trim() : "draft";
  }
  const tasksFile = join(dir, "tasks.md");
  const hasTasks = existsSync(tasksFile);
  const text = hasTasks ? readFileSync(tasksFile, "utf8") : "";
  const read = hasTasks ? readTasks(text, { file: `specs/${feature}/tasks.md` }) : { tasks: [], phases: [], issues: [] };
  const issue = read.issues.find((i) => i.severity === "error");
  if (issue) formatError ??= `${issue.file}:${issue.line}: ${issue.message}`;
  return {
    feature,
    ...(formatError ? { formatError } : {}),
    specStatus,
    hasPlan: existsSync(join(dir, "plan.md")),
    hasTasks,
    tasks: read.tasks.map((t) => ({ id: t.id, done: t.done, phase: t.phase, ...(t.blocked !== undefined ? { blocked: t.blocked } : {}) })),
    phases: read.phases.map((p) => ({
      phase: p.phase,
      title: p.title,
      ...(p.check !== undefined ? { check: p.check } : {}),
      ...(p.result ? { result: p.result } : {}),
    })),
  };
}
