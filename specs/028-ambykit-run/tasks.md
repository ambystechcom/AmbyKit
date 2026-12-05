---
format: 2
feature: 028-ambykit-run
created: 2026-11-16
---

# Tasks — ambykit run (headless lane orchestration)

> Line format: `- [ ] [T###] [P?] [US#] description (file/path)`
> `[x]` = done (source of truth for `ambykit dashboard`). `[P]` = parallelizable. `[US#]` = story tag.
> Gate: no user-story task starts until Foundational completes.
> Each task = one module plus its test file. Test names cite `028:FR-###` / `028:SC-###` (Principle 5).
> `**Verify:**` lines are plain text per spec 020's convention. Tasks marked MANUAL need a live install.
> **Depends on** spec 019 (verdict contract), spec 025 (all fleet state under `src/core/fleet/*`, built first in the
> 1.5 integration batch) and spec 023 (`buildGraph`). 028 imports that code and keeps no copy of it. Golden
> re-records, `ambykit sync` and the manual gate run (T125) are integration steps, not lane steps.

## Phase 1 — Setup

- [x] [T001] [P] Fake headless runner: scripted exit codes, delays, hangs, task check-offs and activity markers
- [x] [T002] [P] Extend spec 025's single `fleet` config object (025 T010 owns the base: stallMinutes 15, restartLimit 2, concurrency 3/2, roundLimit 3, tickSeconds, budgets, workerModel) with 028's own keys only (stopGraceMinutes 10, runner selection); no top-level `run` object
- [x] [T003] [P] Plain import of spec 025's fleet-state modules (`src/core/fleet/*`: `updateRun`, `writeDirective`, `laneStatus`, claim and note helpers); contract test fails if an export 028 uses is missing
```yaml
files:
  T001: ["test/fixtures/fake-runner.mjs"]
  T002: ["src/core/config.ts", "src/core/types.ts", "test/core/config.test.ts"]
  T003: ["test/core/run-fleet-contract.test.ts"]
verify:
  check: "`npm run typecheck && npx vitest run test/core/config.test.ts test/core/run-fleet-contract.test.ts`; an existing `.amby/config.json` without `fleet` still loads."
  result: passed
```

## Phase 2 — Foundational  (blocks all feature work)

- [x] [T010] [P] Run bootstrap over spec 025's run store: create `<feature>.<n>` only on explicit request, read and update run.json through `updateRun`, rebuild from `tasks.md` through 025; add only 028's own supervision files (`lanes/`, `events.jsonl`, `prompts/`) through 025's helpers; no local run-id or state-file code ↪ DEVIATION: run creation, `run.json` and rebuild are 025's; this file also holds 028's own lane files, events, budget meter and the run lock (shared with T051)
- [x] [T011] [P] Runner registry: `RunnerSpec` with claude and codex entries, `verified: false`, invocation fields marked "to verify on a live install"
- [x] [T012] [P] `buildLanePrompt`: task IDs, `@path` artifact references and file ownership only
- [x] [T013] [P] Extract the check-off-aware lane merge from `LaneCommand` into core with a structured per-lane result; `lane merge` behaviour unchanged ↪ DEVIATION: the existing `test/core/lane-merge.test.ts` (015's mergeCheckoffs tests) is kept; the new tests are in `test/core/lane-merge-core.test.ts`
- [x] [T014] [P] Pure scheduler `nextToStart`: total cap and per-type cap from `fleet.concurrency`, stable order; may use spec 023's `buildGraph` for cross-story `depends-on`
- [x] [T015] [P] Pure supervision rules: restart limit, reassignment gate, budget decision; stall comes from spec 025's `laneStatus` (waiting/blocked exempt), with no stall logic of its own
- [x] [T016] [P] Process edge: spawn, signal, wait and liveness behind an injectable interface; Windows executable resolution
- [x] [T017] [P] `RunCommand` skeleton: flags, experimental label, project/feature/lane checks; register in the verb list
```yaml
files:
  T010: ["src/cli/run-files.ts", "test/cli/run-files.test.ts"]
  T011: ["src/core/runners.ts", "test/core/runners.test.ts"]
  T012: ["src/core/run-prompt.ts", "test/core/run-prompt.test.ts"]
  T013: ["src/core/lane-merge.ts", "src/cli/lane.ts", "test/core/lane-merge-core.test.ts"]
  T014: ["src/core/run-schedule.ts", "test/core/run-schedule.test.ts"]
  T015: ["src/core/run-supervise.ts", "test/core/run-supervise.test.ts"]
  T016: ["src/cli/run-process.ts", "test/cli/run-process.test.ts"]
  T017: ["src/cli/run.ts", "src/cli/index.ts", "test/cli/run-skeleton.test.ts"]
verify:
  check: "`npm run typecheck && npx vitest run test/core test/cli/run-process.test.ts test/cli/run-skeleton.test.ts test/cli/lane.test.ts test/cli/lane-merge.test.ts` — existing lane tests still pass after T013."
  result: passed
```
- **Checkpoint:** foundation compiles, pure rules are unit-tested, `ambykit run --help` shows the experimental label.

## Phase 3 — User story US-1  (priority: P1)

- [x] [T030] [P] [US1] Pure launch plan: lanes + assigned runner + prompt file → exact command per lane
- [x] [T031] [P] [US1] `--emit-script` writer: `launch.sh` and `launch.ps1` under `.amby/fleet/<run>/`, launches nothing ↪ DEVIATION: scripts are written to `.amby/fleet/<feature>.scripts/`, not a run directory: `--emit-script` must not create a run, which would block a later one
- [x] [T032] [US1] Wire preview (no `--yes`: print and exit), `--yes` (print then launch hook), `--emit-script`, no-lanes and unknown-feature messages
```yaml
files:
  T030: ["src/core/run-launch-plan.ts", "test/core/run-launch-plan.test.ts"]
  T031: ["src/cli/run-script.ts", "test/cli/run-script.test.ts"]
  T032: ["src/cli/run.ts", "test/cli/run-preview.test.ts"]
verify:
  check: "`npm run typecheck && npx vitest run test/core/run-launch-plan.test.ts test/cli/run-script.test.ts test/cli/run-preview.test.ts` — without `--yes` nothing is spawned (fake runner records zero starts)."
  result: passed
```
- **Checkpoint:** US-1 is demoable (SC-002).

## Phase 4 — User story US-3  (priority: P1)

- [x] [T040] [US3] `runnable()`, runner listing with capabilities, refusal reasons (Principle 4)
- [x] [T041] [US3] Headless-runner section in the compatibility matrix: claude and codex rows, all `unverified`
- [x] [T042] [US3] Doc-sync test: registry and matrix rows agree; an unverified row is never runnable
- [x] [T043] [US3] Wire `--runners` listing and refusal; report a version mismatch and stop the lane when a verified runner fails immediately
- [ ] [T044] [US3] MANUAL: verify Claude Code headless invocation, prompt delivery, exit behaviour and usage reporting on a live install; record version; mark verified
- [ ] [T045] [US3] MANUAL: same for Codex
```yaml
files:
  T040: ["src/core/runners.ts", "test/core/runners.test.ts"]
  T041: ["docs/tool-compatibility.md"]
  T042: ["test/runners-doc-sync.test.ts"]
  T043: ["src/cli/run.ts", "test/cli/run-runners.test.ts"]
  T044: ["src/core/runners.ts", "docs/tool-compatibility.md"]
  T045: ["src/core/runners.ts", "docs/tool-compatibility.md"]
verify:
  check: "`npm run typecheck && npx vitest run test/core/runners.test.ts test/runners-doc-sync.test.ts test/cli/run-runners.test.ts && node scripts/check-docs-sync.mjs`; T044/T045 pass only when each runner's recorded command ran a real lane task on this machine. ? unverified: the tests pass, but T044 and T045 need a live install and the docs-sync check needs the polish tasks (T120-T123)."
```
- **Checkpoint:** US-3 is demoable; the 1.6 runnable list is exactly Claude Code and Codex, and only after T044/T045 (SC-006).

## Phase 5 — User story US-2  (priority: P1)

- [x] [T050] [P] [US2] Launch queue: one process per lane in its lane worktree under the caps, record exit status, assistant chosen from configured tools
- [x] [T051] [P] [US2] Run lock and active-run guard: a second run on the same feature refuses
- [x] [T052] [US2] Wire run creation, state init, the tick loop and resolved caps shown at start ↪ DEVIATION: the loop is split across `run-loop.ts`, `run-session.ts`, `run-plan.ts` and `run-protocol-prompts.ts` (added) so each concern stays small; `run.ts` composes them
```yaml
files:
  T050: ["src/cli/run-launch.ts", "test/cli/run-launch.test.ts"]
  T051: ["src/cli/run-files.ts", "test/cli/run-files.test.ts"]
  T052: ["src/cli/run.ts", "test/cli/run-launch-flow.test.ts"]
verify:
  check: "`npm run typecheck && npx vitest run test/cli/run-launch.test.ts test/cli/run-files.test.ts test/cli/run-launch-flow.test.ts` — two lanes on two fake assistants run in separate worktrees, extra lanes wait for a slot."
  result: passed
```
- **Checkpoint:** US-2 is demoable.

## Phase 6 — User story US-4  (priority: P1)

- [x] [T060] [US4] Supervisor: read markers, `tasks.md` mtime and liveness through spec 025's `laneStatus`; stop and restart with work preserved; pause at the restart limit; reassign only on approval ↪ DEVIATION: 025's `laneStatus` never marks a lane that has not reported as stalled, and its files can predate the process: 028 also treats `unreported` plus idle past the same limit as stalled, and counts only from the process start
- [x] [T061] [US4] Wire the supervisor into the tick loop; keep the stall limit separate from the dashboard idle limit
```yaml
files:
  T060: ["src/cli/run-supervisor.ts", "test/cli/run-supervisor.test.ts"]
  T061: ["src/cli/run.ts", "test/cli/run-stall.test.ts"]
verify:
  check: "`npm run typecheck && npx vitest run test/cli/run-supervisor.test.ts test/cli/run-stall.test.ts` — a hanging fake lane is restarted within stall limit plus one tick (SC-003), paused after two restarts."
  result: passed
```
- **Checkpoint:** US-4 is demoable.

## Phase 7 — User story US-5  (priority: P1)

- [x] [T070] [US5] Merger: merge a finished lane with core lane-merge, one at a time in name order; conflict aborts the merge, leaves the lane intact and pauses; blocked or unchecked lanes are not merged
- [x] [T071] [US5] Wire merges into the loop, resume after a person resolves a conflict, report unfinished lanes
```yaml
files:
  T070: ["src/cli/run-merger.ts", "test/cli/run-merger.test.ts"]
  T071: ["src/cli/run.ts", "test/cli/run-merge.test.ts"]
verify:
  check: "`npm run typecheck && npx vitest run test/cli/run-merger.test.ts test/cli/run-merge.test.ts test/cli/lane-merge.test.ts` — one clean and one conflicting lane: the first merges, the second pauses."
  result: passed
```
- **Checkpoint:** US-5 is demoable.

## Phase 8 — User story US-6  (priority: P1)

- [x] [T080] [US6] Budget guard: wall-clock and task-count always, token ceiling only where the runner reports usage; stop launching, write stop directives, terminate after the stop grace
- [x] [T081] [US6] Wire budgets: defaults shown at start, "ceiling not enforceable for this runner" notice, reason recorded in the run state
```yaml
files:
  T080: ["src/cli/run-budget.ts", "test/cli/run-budget.test.ts"]
  T081: ["src/cli/run.ts", "test/cli/run-budget-flow.test.ts"]
verify:
  check: "`npm run typecheck && npx vitest run test/cli/run-budget.test.ts test/cli/run-budget-flow.test.ts` — a tiny wall-clock budget stops the run and records why (SC-004)."
  result: passed
```
- **Checkpoint:** US-6 is demoable; all P1 stories done.

## Phase 9 — User story US-7  (priority: P2)

- [x] [T090] [US7] Gates (028 is the single gate owner): detect a completed story checkpoint, wait on `gates[]` in run.json (TTY prompt or recorded decision); `approveGate`/`rejectGate` update it through spec 025's `updateRun` with the reason, and are the one function the dashboard (spec 029 T092) also calls ↪ DEVIATION: approving a move to another assistant (`approveReassign`) lives beside the gate functions, and `ambykit run approve --reassign=<lane>:<assistant>` records it (FR-009)
- [x] [T091] [US7] `approve` and `reject` subcommands calling the same `approveGate`/`rejectGate`, `--unattended` shown at start, gate wiring
```yaml
files:
  T090: ["src/core/run-gate-actions.ts", "src/cli/run-gates.ts", "test/core/run-gate-actions.test.ts", "test/cli/run-gates.test.ts"]
  T091: ["src/cli/run.ts", "test/cli/run-approve.test.ts"]
verify:
  check: "`npm run typecheck && npx vitest run test/cli/run-gates.test.ts test/cli/run-approve.test.ts` — the run does not start the next prepared lane set until approval is recorded."
  result: passed
```
- **Checkpoint:** US-7 is demoable.

## Phase 10 — User story US-8  (priority: P2)

- [x] [T100] [US8] Control: read directives each tick through spec 025's directive reader and write pause/resume/stop only through its `writeDirective` / `ambykit directive` (short lane form in file names), apply at the lane's next report (finish the current task first), record obeyed ↪ DEVIATION: a `continue` directive also resumes an escalated review lane, and `--continue-run` revives stopped and unfinished lanes by writing `continue` through 025's writer
- [x] [T101] [US8] `--continue-run <run>` (not `--resume`, which clashes with the `resume` directive), SIGINT/SIGTERM save-and-exit, and a test that a second host (the `/amby.run` prompt of spec 019 or the dashboard) reads the same pause/resume/stop state
```yaml
files:
  T100: ["src/cli/run-control.ts", "test/cli/run-control.test.ts"]
  T101: ["src/cli/run.ts", "test/cli/run-resume.test.ts"]
verify:
  check: "`npm run typecheck && npx vitest run test/cli/run-control.test.ts test/cli/run-resume.test.ts` — pause then resume from a new process repeats no completed task (SC-005)."
  result: passed
```
- **Checkpoint:** US-8 is demoable; all directive writes go through spec 025's writer.

## Phase 11 — User story US-9  (priority: P2)

- [x] [T110] [P] [US9] Review-loop state machine: rounds from `fleet.roundLimit`, spec 019's verdict contract (`verdicts/<lane>.<role>.<round>.json`, `{verdict: pass|fail, findings: [{id, severity, finding, fix}]}`), escalation at the limit
- [x] [T111] [P] [US9] Role-job prompts for QA and architect: role file by `@` reference plus the phase's `Verify:` line
- [x] [T112] [US9] Protocol runner: launch QA and architect jobs as processes, return finding IDs to the same lane's worker, release claims at check-off through spec 025's claim helpers ↪ DEVIATION: a reviewer that stops after a budget stop sends the lane back to `finished` so a continued run reviews it again
- [x] [T113] [US9] Wire the protocol before merge so a failing Verify never merges
```yaml
files:
  T110: ["src/core/run-review.ts", "test/core/run-review.test.ts"]
  T111: ["src/core/run-prompt.ts", "test/core/run-prompt.test.ts"]
  T112: ["src/cli/run-protocol.ts", "test/cli/run-protocol.test.ts"]
  T113: ["src/cli/run.ts", "test/cli/run-team.test.ts"]
verify:
  check: "`npm run typecheck && npx vitest run test/core/run-review.test.ts test/core/run-prompt.test.ts test/cli/run-protocol.test.ts test/cli/run-team.test.ts` — a failing Verify line is never merged and the loop ends within the round limit (SC-009)."
  result: passed
```
- **Checkpoint:** US-9 is demoable.

## Phase 12 — Polish

- [x] [T120] [P] `ambykit run` reference with flags, subcommands and the experimental note
- [x] [T121] [P] Site CLI reference lists the `run` verb
- [x] [T122] [P] Add `run` to the CLI structure map; this line is also edited by spec 024 T093, and whichever lands second rewrites it
- [x] [T123] [P] Changelog entry under Unreleased
- [x] [T124] [P] FR-coverage test: every `028:FR-###` appears in a test name
- [ ] [T125] MANUAL, integration step (not a lane step): 1.6 gate — run this feature's lanes on Claude Code and Codex on AmbyKit itself and record the result
```yaml
files:
  T120: ["docs/cli-reference.md"]
  T121: ["site/src/content/docs/cli/index.mdx"]
  T122: ["AGENTS.md"]
  T123: ["CHANGELOG.md"]
  T124: ["test/run-fr-coverage.test.ts"]
  T125: ["specs/028-ambykit-run/gate-report.md"]
verify:
  check: "`npm run typecheck && npm test && node scripts/check-docs-sync.mjs`; T125 passes when both lanes merged with every lane task checked off (SC-001, SC-008). ? unverified: typecheck, the docs-sync check and every 028 test pass, but the 10 emitter-golden tests fail until the integration batch re-records them for spec 019's /amby.run files, and T125 is the manual gate."
```
