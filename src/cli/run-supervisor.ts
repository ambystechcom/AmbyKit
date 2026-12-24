import { laneStatus, readDirective, readRun, updateRun, type RunLane } from "../core/fleet/index.js";
import { isFailed } from "../core/query.js";
import { escalate } from "../core/run-gate-actions.js";
import { isImmediateFailure, mustTerminate, restartDecision } from "../core/run-supervise.js";
import { startJob } from "./run-launch.js";
import { laneOpenTasks } from "./run-plan.js";
import { event, isRunning, save, stopProcess, type LaneRuntime, type Session } from "./run-session.js";
import { accountResult, addTaskEvents, enforceBudgets } from "./run-budget.js";
import { deniedSummary } from "../core/run-result.js";

/**
 * The supervisor (feature 028, FR-008..FR-010): what happens when a lane's process ends, and when it goes
 * quiet. *Whether a lane is stalled* is spec 025's `laneStatus`: no report and no `tasks.md` change for
 * `fleet.stallMinutes`, with waiting, blocked, paused and done lanes exempt. 028 keeps no stall logic of its
 * own; it only restarts (work preserved: the prompt lists the unchecked tasks) or pauses at the limit.
 */

/** Record how a worker's process ended: finished, unfinished, or failed at once (a command mismatch). */
export function collectExits(s: Session): void {
  for (const rt of s.lanes) {
    if (rt.stallStop || rt.job !== "worker" || rt.file.status !== "running" || !rt.exit || rt.exitedMs === undefined) continue;
    const exit = rt.exit;
    const ranMs = rt.exitedMs - (rt.startedMs ?? rt.exitedMs);
    rt.file.exit = { code: exit.code, signal: exit.signal };
    rt.file.exitedAt = new Date(rt.exitedMs).toISOString();
    delete rt.handle;
    delete rt.file.pid;
    const open = laneOpenTasks(rt.ref);
    // 033 (live check): the runner's own result, when it writes one. Exit 0 alone does not prove the lane did its work.
    const result = accountResult(s, rt);
    const denied = result ? deniedSummary(result) : undefined;
    const unsuccessful = exit.incompleteShutdown || exit.signal !== null || (exit.code !== null && exit.code !== 0);
    if (result?.failed && rt.stopAskedMs === undefined) {
      rt.file.status = "failed";
      rt.file.reason = `the ${rt.assistant} turn failed: ${result.failed}${denied ? `; refused tools: ${denied}` : ""}`;
      event(s, "failed", rt, rt.file.reason);
      s.say(`${rt.file.lane}: ${rt.file.reason}. It will not be merged.`);
    } else if (unsuccessful && rt.stopAskedMs === undefined && !pauseOrStop(s, rt) && (!denied || !open.length)) {
      rt.file.status = "failed";
      const immediate = isImmediateFailure({ code: exit.code, ranMs });
      rt.file.reason = exit.incompleteShutdown
        ? "could not confirm process tree shutdown. Check the lane before continuing"
        : immediate
          ? `the ${rt.assistant} command exited at once with code ${exit.code ?? exit.signal}. Its recorded command may no longer match the installed version (see docs/tool-compatibility.md)`
          : `the ${rt.assistant} command exited with code ${exit.code ?? exit.signal}`;
      event(s, "failed", rt, rt.file.reason);
      s.say(`${rt.file.lane}: ${rt.file.reason}`);
    } else if (open.length === 0 && !unsuccessful) {
      rt.file.status = "finished";
      rt.round = rt.round || 1;
      event(s, "finished", rt, denied ? `every task is checked off (refused along the way: ${denied})` : "every task is checked off");
      s.say(`${rt.file.lane}: finished`);
    } else if (rt.stopAskedMs !== undefined) {
      // asked to stop (a directive or a budget): the exit is the obeying, not a failure
      rt.file.status = "stopped";
      event(s, "stopped", rt, `${open.length} task(s) left open`);
    } else if (pauseOrStop(s, rt)) {
      // a worker that ends its turn after a pause or stop directive is obeying it, not failing (FR-016)
      const d = pauseOrStop(s, rt)!;
      rt.file.status = d.action === "stop" ? "stopped" : "paused";
      rt.file.pausedAt = d.at;
      event(s, "exited", rt, `after a ${d.action} directive, ${open.length} task(s) open`);
    } else if (denied) {
      // the assistant ended its turn because it could not do the work: say which tools, so the runner command can be fixed
      rt.file.status = "failed";
      rt.file.reason = `the ${rt.assistant} turn ended with ${open.length} task(s) still open after these tools were refused: ${denied}`;
      event(s, "failed", rt, rt.file.reason);
      s.say(`${rt.file.lane}: ${rt.file.reason}. It will not be merged.`);
    } else {
      rt.file.status = "unfinished";
      rt.file.reason = `the process ended with ${open.length} task(s) still open: ${open.join(", ")}`;
      event(s, "unfinished", rt, rt.file.reason);
      s.say(`${rt.file.lane}: ${rt.file.reason}. It will not be merged.`);
    }
    save(s, rt);
  }
}

/** The lane's pause or stop directive, when it has one: the reason its process ending is not a failure. */
function pauseOrStop(s: Session, rt: LaneRuntime): { action: "pause" | "stop"; at: string } | null {
  const d = readDirective(s.root, s.run, rt.file.lane);
  return d && (d.action === "pause" || d.action === "stop") ? { action: d.action, at: d.at } : null;
}

/** Detect stalled workers and restart them or pause them at the restart limit (FR-008, FR-009, FR-010). */
export function superviseStalls(s: Session): void {
  for (const rt of s.lanes) {
    if (rt.stallStop) {
      if (isRunning(s, rt)) {
        if (s.now() - rt.stallStop.at >= s.settings.stopGraceMinutes * 60_000) stopProcess(s, rt, "SIGKILL");
        continue;
      }
      if (rt.exit) completeStall(s, rt);
      continue;
    }
    if (s.stopReason || rt.job !== "worker" || rt.file.status !== "running" || !isRunning(s, rt)) continue;
    if (rt.stopAskedMs !== undefined) continue; // stopping: the stop grace handles it
    const st = laneStatus(s.root, { feature: s.feature, lane: rt.file.lane, run: s.run, now: s.now() });
    if (isFailed(st)) continue;
    // 025's `laneStatus` is the one idle measure. Two things it cannot know: a lane that never reported is
    // `unreported` (never stalled there), and a lane's files may be older than this process. So a lane is
    // stalled here when 025 says so, or has never reported and is idle past the same limit, and only once this
    // process has itself been running that long.
    const idleStalled = st.stalled || (st.state === "unreported" && (st.idleMinutes ?? 0) >= st.stallMinutes);
    const sinceStart = rt.startedMs === undefined ? Infinity : (s.now() - rt.startedMs) / 60_000;
    const stalled = idleStalled && sinceStart >= st.stallMinutes;
    const decision = restartDecision({ stalled, restarts: rt.file.restarts, limit: s.settings.restartLimit });
    if (decision === "none") continue;
    rt.stallStop = { action: decision, at: s.now() };
    event(s, "stalled", rt, `no report or task change for ${st.idleMinutes ?? "?"} minutes`);
    stopProcess(s, rt, "SIGTERM");
    if (!isRunning(s, rt)) completeStall(s, rt);
  }
}

function completeStall(s: Session, rt: LaneRuntime): void {
  const action = rt.stallStop!.action;
  const uncertain = rt.exit?.incompleteShutdown;
  accountResult(s, rt);
  delete rt.stallStop;
  delete rt.handle;
  delete rt.file.pid;
  delete rt.exit;
  if (s.stopReason || rt.stopAskedMs !== undefined || pauseOrStop(s, rt)) {
    rt.file.status = pauseOrStop(s, rt)?.action === "pause" ? "paused" : "stopped";
  } else if (action === "restart" && !uncertain) {
    rt.file.restarts += 1;
    syncRunLane(s, rt);
    addTaskEvents(s, 1);
    rt.file.status = "queued";
    enforceBudgets(s);
    s.say(`${rt.file.lane}: stalled, restarting (${rt.file.restarts} of ${s.settings.restartLimit})`);
    if (!s.stopReason) startJob(s, rt, "worker", { restart: true });
  } else {
    rt.file.status = "paused";
    rt.file.pausedAt = new Date(s.now()).toISOString();
    rt.file.reason = uncertain ? "could not confirm process tree shutdown. Check the lane before resuming"
      : `stalled again after ${rt.file.restarts} restarts; a person must decide`;
    escalate(s.root, s.run, { kind: "restart-limit", lane: rt.file.lane, assistant: rt.assistant, restarts: rt.file.restarts });
    event(s, "paused", rt, rt.file.reason);
    s.say(`${rt.file.lane}: ${rt.file.reason}. Resume it with: ambykit directive ${s.feature} ${rt.file.lane} resume`);
  }
  save(s, rt);
}

/** Keep spec 025's `lanes[].restarts` equal to the lane file's (the run record is what other hosts read). */
export function syncRunLane(s: Session, rt: LaneRuntime): void {
  const rec = readRun(s.root, s.run);
  if (!rec) return;
  const lanes: RunLane[] = rec.lanes.map((l) => (l.lane === rt.ref.name ? { ...l, restarts: rt.file.restarts } : l));
  updateRun(s.root, s.run, { lanes });
}

/** After a stop was asked for, terminate a lane that still has not reported once the stop grace is over. */
export function enforceStopGrace(s: Session): void {
  for (const rt of s.lanes) {
    if (rt.stopAskedMs === undefined || !isRunning(s, rt)) continue;
    const st = laneStatus(s.root, { feature: s.feature, lane: rt.file.lane, run: s.run, now: s.now() });
    const last = !isFailed(st) && st.lastReportAt ? Date.parse(st.lastReportAt) : null;
    if (mustTerminate({ stopRequestedAt: rt.stopAskedMs, lastReportAt: last, now: s.now(), graceMinutes: s.settings.stopGraceMinutes })) {
      stopProcess(s, rt, "SIGTERM");
      event(s, "terminated", rt, `no report within the ${s.settings.stopGraceMinutes}-minute stop grace`);
      s.say(`${rt.file.lane}: terminated after the stop grace`);
    }
  }
}

/**
 * A process from an earlier session (`--continue-run`) has no handle to tell us how it ended. When its pid is
 * gone, record an exit with no code so the normal rules classify it (finished, or unfinished with tasks open).
 */
export function noteAdoptedExits(s: Session): void {
  for (const rt of s.lanes) {
    if (rt.handle || rt.exit || (rt.file.status !== "running" && rt.file.status !== "reviewing")) continue;
    if (rt.file.pid === undefined || s.port.isAlive(rt.file.pid)) continue;
    if (rt.file.status === "reviewing" && rt.job === "worker") {
      delete rt.file.pid;
      delete rt.file.review;
      rt.file.status = "finished";
      save(s, rt);
      continue;
    }
    rt.exit = { code: null, signal: null };
    rt.exitedMs = s.now();
    rt.startedMs ??= rt.exitedMs - 60_000; // unknown start: never read as an immediate failure
  }
}
