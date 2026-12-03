import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { parseVerdict, runDir, updateRun } from "../core/fleet/index.js";
import { git } from "../core/git.js";
import { featureBranch } from "../core/lane-merge.js";
import { escalate } from "../core/run-gate-actions.js";
import { buildPhaseCheckPrompt } from "../core/run-prompt.js";
import { runnable } from "../core/runners.js";
import { readPhases } from "../core/spec-format/dispatch.js";
import { applyEdit, setVerifyResult } from "../core/spec-format/write.js";
import { addTaskEvents, addTokens } from "./run-budget.js";
import { runHeld } from "./run-control.js";
import { writePromptFile } from "./run-files.js";
import { laneArtifacts } from "./run-plan.js";
import type { ExitInfo, ProcessHandle } from "./run-process.js";
import { absoluteRunDir, laneIsLastStage } from "./run-protocol-prompts.js";
import { event, type LaneRuntime, type Session } from "./run-session.js";

/**
 * The phase check on the merged code (the 2.0 dogfood, gap G3). When a phase's last stage runs several lanes in
 * parallel, no single lane holds the whole phase, so its reviewers judge their own tasks only (`sharesLastStage`) and
 * the phase's Verify line runs once, after every lane of the phase has merged, in the feature branch's checkout. A
 * pass is recorded as the phase's Verify result (`✓ passed`, committed on the feature branch) and the run moves on; a
 * fail is recorded the same way, and the run stops for a person: they fix the merged code, then continue the run, and
 * the check runs again. A phase whose result already reads `passed` is not checked again.
 */

export interface PhaseCheckJob {
  phase: number;
  round: number;
  assistant: string;
  handle?: ProcessHandle;
  exit?: ExitInfo;
}

export type PhaseCheckOutcome = { kind: "attention"; message: string } | "wait" | null;

/** Is this lane one of several parallel lanes of its phase's last stage? Its reviewers then skip the phase's Verify line. */
export function sharesLastStage(s: Session, rt: LaneRuntime): boolean {
  if (!laneIsLastStage(rt)) return false;
  const phase = rt.ref.manifest.phase;
  return s.lanes.some((o) => o !== rt && o.ref.manifest.phase === phase && laneIsLastStage(o));
}

/** The verdict file of a phase check, relative to the run directory. */
export const phaseVerdictFile = (phase: number, round: number): string => `verdicts/phase-${phase}.qa.${round}.json`;

/**
 * Run the merged-code check of the lowest phase that needs one. `null`: nothing to check (or every check passed), go on;
 * `"wait"`: a check is running or held, poll again; an attention outcome: the check failed and a person must act.
 */
export function mergedPhaseCheck(s: Session): PhaseCheckOutcome {
  const phases = [...new Set(s.lanes.map((l) => l.ref.manifest.phase))].sort((a, b) => a - b);
  for (const phase of phases) {
    const lanes = s.lanes.filter((l) => l.ref.manifest.phase === phase);
    if (lanes.some((l) => l.file.status !== "merged")) continue;
    const shared = lanes.filter((l) => laneIsLastStage(l));
    if (shared.length < 2) continue;
    const where = featureCheckout(s);
    if (!where) continue;
    const ph = readPhases(readFileSync(where.tasks, "utf8")).find((p) => p.phase === phase);
    if (!ph?.check || ph.result === "passed") continue;
    return step(s, phase, shared, where, `**Verify:** ${ph.check}`);
  }
  return null;
}

/** Stop a running phase check (an interrupt or a budget stop). */
export function stopPhaseCheck(s: Session, signal: "SIGTERM" | "SIGKILL" = "SIGTERM"): void {
  const job = s.phaseCheck;
  if (job?.handle && !job.exit && job.handle.alive()) job.handle.kill(signal);
  delete s.phaseCheck;
}

function featureCheckout(s: Session): { dir: string; tasks: string } | null {
  const fb = featureBranch(s.root, s.feature);
  if (!fb?.checkout) return null;
  const tasks = join(fb.checkout, "specs", s.feature, "tasks.md");
  return existsSync(tasks) ? { dir: fb.checkout, tasks } : null;
}

function step(s: Session, phase: number, lanes: LaneRuntime[], where: { dir: string; tasks: string }, verify: string): PhaseCheckOutcome {
  const job = s.phaseCheck?.phase === phase ? s.phaseCheck : undefined;
  if (!job) {
    if (s.stopReason || runHeld(s)) return "wait";
    return start(s, phase, lanes, where.dir, verify, 1);
  }
  if (!job.exit) return "wait";
  return judge(s, job, lanes, where);
}

function start(s: Session, phase: number, lanes: LaneRuntime[], cwd: string, verify: string, round: number): PhaseCheckOutcome {
  const assistant = lanes[0]!.assistant;
  const can = runnable(assistant, s.registry);
  if (!can.ok) return fail(s, phase, `the phase check could not start on ${assistant}: ${can.reason}`);
  const verdictFile = phaseVerdictFile(phase, round);
  rmSync(join(runDir(s.root, s.run), verdictFile), { force: true }); // a verdict left by an earlier session is not this check's
  const prompt = buildPhaseCheckPrompt({
    feature: s.feature,
    phase,
    lanes: lanes.map((l) => l.file.lane),
    run: s.run,
    round,
    verify,
    artifacts: laneArtifacts(lanes[0]!.ref),
    verdictFile,
    runDir: absoluteRunDir(s),
  });
  const file = writePromptFile(s.root, s.run, `phase-${phase}.qa.${round}`, prompt);
  const command = can.runner.invoke({
    prompt,
    promptFile: file,
    ...(s.settings.workerModel ? { model: s.settings.workerModel } : {}),
    allowedCommands: s.settings.allowedCommands,
    addDirs: [runDir(s.root, s.run)],
  });
  let handle: ProcessHandle;
  try {
    handle = s.port.spawn({
      exe: command.exe,
      args: command.args,
      cwd,
      ...(command.stdin !== undefined ? { stdin: command.stdin } : {}),
      ...(can.runner.readResult ? { captureStdout: true } : {}),
    });
  } catch (err) {
    return fail(s, phase, `the phase check could not start on ${assistant}: ${(err as Error).message}`);
  }
  const job: PhaseCheckJob = { phase, round, assistant, handle };
  s.phaseCheck = job;
  void handle.exited.then((info) => {
    if (s.phaseCheck === job) job.exit = info;
  });
  addTaskEvents(s, 1);
  event(s, "phase-check-started", undefined, `phase ${phase} on the merged code (${lanes.map((l) => l.file.lane).join(", ")}), ${assistant}`);
  s.say(`Phase ${phase}: every lane merged; running its Verify line on the merged code (${assistant})`);
  return "wait";
}

function judge(s: Session, job: PhaseCheckJob, lanes: LaneRuntime[], where: { dir: string; tasks: string }): PhaseCheckOutcome {
  delete s.phaseCheck;
  const runner = s.registry.find((r) => r.id === job.assistant);
  const usage = runner?.readResult && job.exit?.stdout !== undefined ? runner.readResult(job.exit.stdout)?.usage : undefined;
  if (usage) addTokens(s, usage.tokens);
  if (s.stopReason) return "wait"; // stopped, not finished: it runs again when the run is continued
  const path = join(runDir(s.root, s.run), phaseVerdictFile(job.phase, job.round));
  const parsed = existsSync(path) ? parseVerdict(readFileSync(path, "utf8")) : null;
  const verdict = parsed?.ok ? parsed.verdict : null;
  if (verdict?.verdict === "pass") {
    record(s, where, job.phase, "passed", "");
    event(s, "phase-check-passed", undefined, `phase ${job.phase}`);
    s.say(`Phase ${job.phase}: its Verify line passed on the merged code`);
    return null;
  }
  const why = !verdict
    ? parsed && !parsed.ok
      ? `its verdict could not be read: ${parsed.error}`
      : "the phase check wrote no verdict"
    : verdict.findings.map((f) => `${f.id}: ${f.finding}`).join("; ") || "failed with no finding";
  record(s, where, job.phase, "failed", why);
  return fail(s, job.phase, `phase ${job.phase}'s Verify line failed on the merged code of ${lanes.map((l) => l.file.lane).join(", ")}: ${why}`);
}

/** Record the result on the feature branch (the file the next stage and the checkpoint read) and commit it there. */
function record(s: Session, where: { dir: string; tasks: string }, phase: number, result: "passed" | "failed", why: string): void {
  const out = applyEdit(where.tasks, (text) => setVerifyResult(text, phase, result, why));
  if (!out.ok) return;
  const rel = `specs/${s.feature}/tasks.md`;
  try {
    git(where.dir, ["add", "--", rel]);
    git(where.dir, ["commit", "-q", "-m", `${s.feature} phase ${phase}: Verify ${result} on the merged code (ambykit run ${s.run})`, "--", rel]);
  } catch {
    // nothing to commit (the same result was already recorded): the file is as it should be
  }
}

function fail(s: Session, phase: number, reason: string): PhaseCheckOutcome {
  escalate(s.root, s.run, { kind: "phase-check", phase, reason });
  updateRun(s.root, s.run, { status: "waiting-person", needsDecision: true });
  event(s, "phase-check-failed", undefined, reason);
  s.say(reason);
  return {
    kind: "attention",
    message: `Run ${s.run} stopped: ${reason}. Fix it on the ${s.feature} branch, then continue with --continue-run=${s.run}; the check runs again.`,
  };
}
