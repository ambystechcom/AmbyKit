import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseVerdict, readRun, runDir, runDirRel, updateRun } from "../core/fleet/index.js";
import { escalate } from "../core/run-gate-actions.js";
import { reviewStep } from "../core/run-review.js";
import { accountResult, addTaskEvents, enforceBudgets } from "./run-budget.js";
import { startJob } from "./run-launch.js";
import { verdictFile } from "./run-protocol-prompts.js";
import { event, isRunning, save, type LaneRuntime, type Session } from "./run-session.js";
import { jobHeld } from "./run-control.js";

/**
 * The team protocol as processes (feature 028, FR-018): the same QA, architect and review loop `/amby.run`
 * runs at prompt level, with each reviewer launched as a process of the lane's own assistant. A finished lane
 * is reviewed by QA, then the architect; either one's failure goes back to the *same lane's worker* as finding
 * IDs only; after `fleet.roundLimit` failed rounds the loop stops and asks a person. Only a lane that passes
 * both becomes `ready` to merge, so a failing Verify line can never reach the merger (SC-009).
 */

/** Move every finished or reviewing lane one step along the loop. */
export function advanceReviews(s: Session, review: boolean): void {
  for (const rt of s.lanes) {
    if (rt.file.status === "finished") {
      if (s.stopReason) continue;
      if (!review) {
        rt.file.status = "ready";
        save(s, rt);
        continue;
      }
      if (jobHeld(s, rt)) continue; // paused or stopped: no review starts until the lane is resumed
      rt.stage = rt.resumeStage ?? "qa";
      delete rt.resumeStage;
      rt.round = rt.round || 1;
      begin(s, rt);
    } else if (rt.file.status === "reviewing" && rt.job !== "worker" && !isRunning(s, rt) && rt.exit) {
      judge(s, rt);
    }
  }
}

function begin(s: Session, rt: LaneRuntime): void {
  const role = rt.stage ?? "qa";
  const name = verdictFile(rt, role, rt.round);
  // A continuation can repeat a round. Neither the run copy nor a lane-relative fallback belongs to this attempt.
  rmSync(join(runDir(s.root, s.run), name), { force: true });
  rmSync(join(rt.ref.root, runDirRel(s.root, s.run), name), { force: true });
  recordStage(s, rt);
  if (!startJob(s, rt, role)) return;
  event(s, "review-started", rt, `${rt.stage} round ${rt.round}`);
}

function recordStage(s: Session, rt: LaneRuntime): void {
  if (!readRun(s.root, s.run)) return;
  updateRun(s.root, s.run, { stage: rt.stage ?? "working", round: rt.round });
}

/**
 * Where the reviewer's verdict is: the run directory (the prompt gives its absolute path), or, when a reviewer wrote the
 * same relative path inside the lane's checkout it runs in, that copy (the 2.0 dogfood: a relative path in the prompt
 * made every verdict land in the lane, and the run reported "no verdict"). A copy in the lane is moved into the run
 * directory, so the lane's checkout stays clean and can merge. Null when neither exists.
 */
export function verdictLocation(s: Session, rt: LaneRuntime, role: "qa" | "architect"): string | null {
  const name = verdictFile(rt, role, rt.round);
  const main = join(runDir(s.root, s.run), name);
  if (existsSync(main)) return main;
  const inLane = join(rt.ref.root, runDirRel(s.root, s.run), name);
  if (!existsSync(inLane)) return null;
  mkdirSync(dirname(main), { recursive: true });
  renameSync(inLane, main);
  return main;
}

function judge(s: Session, rt: LaneRuntime): void {
  const exit = rt.exit!;
  const result = accountResult(s, rt);
  delete rt.file.review;
  enforceBudgets(s);
  if (s.stopReason) {
    // the reviewer was stopped, not finished: review this lane again when the run is continued
    delete rt.exit;
    delete rt.handle;
    delete rt.file.pid;
    rt.file.status = "finished";
    save(s, rt);
    return;
  }
  const role = rt.stage ?? "qa";
  const limit = readRun(s.root, s.run)?.limit || s.settings.roundLimit;
  // Adopted jobs have no handle or exit code. Only a fresh verdict for the saved attempt can count.
  const adopted = !rt.handle && exit.code === null && exit.signal === null;
  const succeeded = (exit.code === 0 || adopted) && !result?.failed && !exit.incompleteShutdown;
  const path = succeeded ? verdictLocation(s, rt, role) : null;
  const verdict = path ? parseVerdict(readFileSync(path, "utf8")) : null;
  const step = reviewStep({ stage: role, round: rt.round, failedRounds: rt.file.failedRounds ?? 0, limit, reviewerDone: true, verdict });
  delete rt.exit;
  delete rt.handle;
  delete rt.file.pid;
  if (step.kind === "advance") {
    rt.stage = "architect";
    event(s, "review-passed", rt, `${role} round ${rt.round}`);
    if (jobHeld(s, rt)) {
      // paused: the architect review starts when the lane is resumed (the lane waits as finished, at this stage)
      rt.resumeStage = "architect";
      rt.file.status = "finished";
      save(s, rt);
      return;
    }
    begin(s, rt);
  } else if (step.kind === "pass") {
    rt.file.status = "ready";
    delete rt.stage;
    save(s, rt);
    recordStage(s, rt);
    event(s, "review-passed", rt, `${role} round ${rt.round}; ready to merge`);
    s.say(`${rt.file.lane}: reviews passed`);
  } else if (step.kind === "fix") {
    rt.file.failedRounds = step.failedRounds;
    rt.pendingFindings = step.findings;
    rt.round += 1;
    rt.stage = "qa";
    rt.file.status = "queued";
    save(s, rt);
    addTaskEvents(s, 1);
    event(s, "review-failed", rt, `${role} found ${step.findings.join(", ")}; sent back to the worker`);
    s.say(`${rt.file.lane}: ${role} review failed (${step.findings.join(", ")}); back to the worker`);
  } else if (step.kind === "escalate") {
    rt.file.status = "escalated";
    rt.file.pausedAt = new Date(s.now()).toISOString();
    rt.file.failedRounds = step.failedRounds;
    rt.file.reason = step.reason;
    save(s, rt);
    escalate(s.root, s.run, { kind: "review", lane: rt.file.lane, reason: step.reason, findings: step.findings, rounds: step.failedRounds });
    event(s, "escalated", rt, step.reason);
    s.say(`${rt.file.lane}: ${step.reason}. A person decides.`);
  }
}
