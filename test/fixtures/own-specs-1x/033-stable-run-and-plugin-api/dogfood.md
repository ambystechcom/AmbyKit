# Dogfood run — one fleet builds two dependent features (033 T071, 031 T094)

The owner's verdict (2026-12-04): **passed**. Fleet-2 built two dependent features by itself, and no person did any task work. The fleet planned the order, prepared every stage, and ran a worker, a QA review and an architect review per lane. It merged the lanes, checked the merged code and waited at each story checkpoint. A person approved checkpoints, changed settings, revised two success criteria, restarted the supervisor and resolved one merge by hand; each is listed below. The first attempt (fleet-1, failed) stays at the end of this file.

- **Fleet run id:** fleet-2 (runs `039-parallel-reads-sibling-output.1`, `040-lane-orders-sibling-readers.1`)
- **Runner:** claude (verified: Windows, `>=2.1.332 <3.0.0`; see `verification/claude-windows.md`)
- **Versions:** Claude Code 2.1.337, Node 24.22.3, Windows 11; AmbyKit from `main` (#65, #67 merged; #68 and #69 merged during the run, and the supervisor restarted on that build)
- **Features:** 039 `parallel-reads-sibling-output` (`analyze` warns when a `[P]` task names a file a sibling `[P]` task writes) → 040 `lane-orders-sibling-readers` (`lane --next` holds such a task back to a later stage; 040 depends on 039)
- **Result:** passed (2026-12-04; no task work by a person; interventions below)

## What the fleet did by itself

- Planned the order (040 waits for 039) and kept to it. The run was attended: each story checkpoint waited for the owner.
- Prepared every stage itself: 039 in 8 lanes over 4 phases, 040 in 11 lanes over 4 phases.
- Ran a worker, a QA review and an architect review per lane, then committed and merged every lane but one into its feature branch.
- After a parallel last stage merged, ran the phase's Verify line once on the merged code (039 phase 3, 040 phase 2; the G3 fix from #65) and recorded `result: passed` in `tasks.md`.
- Merged 039's branch into 040's before 040's first lane, so 040 was built on 039's `siblingReads`.
- Opened four story checkpoints (039 phase-2 and phase-3, 040 phase-2 and phase-3); the owner approved each.
- Result on 040's branch (it holds 039): every task ticked (039 10/10, 040 12/12); typecheck clean; 2,866 tests pass; `analyze` clean; `trace 039` 9/9 and `trace 040` 8/8; docs in sync.
- Totals: 19 lanes, 26 task events, about 145,600 reported tokens, about $14.38 (claude JSON results).

## Where a person stepped in (no task work)

1. **Allowed commands.** The owner added `git log` and `git show` (a worker reading history), then `npm run build` (039 T030, the full check, needed a build of the lane to run the CLI) to `fleet.allowedCommands`.
2. **Prompt fix #69.** 039 T030 then failed again: the worker piped and chained allowed commands (`npm run typecheck 2>&1 | Select-Object -Last 5`), and Claude Code refuses each extra piece. #69 tells every headless job to run each command on its own; the next attempt passed.
3. **Budget.** The wall-clock meter counted 18 hours overnight while 039's lane-2-2 waited for a person as `unfinished`. The owner raised the budget 360 → 1500 minutes, and #68 stops the meter on an unfinished lane.
4. **Two success criteria revised (owner decisions).** 039 SC-001 asked for a finding on 038's real task list, whose T013 never names the path; the fixture now names it as `/amby.tasks` writes it today. 039 SC-003 (timing before and after) needs a build without the check and a timing wrapper, which a lane cannot have; it moved to a person measurement after the run: `analyze` best of 5, before (main) 365/323 ms, after (039) 326/335 ms, worst +3.7%, so it is met.
5. **One hand merge.** lane-2-2's merge conflicted in 039's `tasks.md`: its T012 tick carried a DEVIATION note next to the T013 tick merged just before. The run resolves tick-only conflicts; the owner merged it keeping both lines, and the run carried on by itself.
6. **Restarts.** The supervisor was restarted 6 times: two settings changes, reviving an unfinished lane, the budget raise, the #69 build with the SC-003 revision, and once when the session that started it closed.

## Gaps found in the re-run

| # | Gap | Where | Status |
|---|---|---|---|
| G7 | Workers piped and chained allowed commands, and the prefix rules refused them | `src/core/run-prompt.ts` | fixed in #69 |
| G8 | The wall-clock meter counted time on an `unfinished` lane waiting for a person | `src/cli/run-budget.ts` | fixed in #68 |
| G9 | `run resume` does not requeue an `unfinished` lane; only a continue does | `src/cli/run-control.ts` | open |
| G10 | The check-off merge cannot resolve a note next to an adjacent tick | `src/core/lane-merge.ts` | open |
| G11 | A restart re-runs a passed phase's merged-code check: `laneIsLastStage` reads the lane worktree's current `tasks.md`, where every task is done | `src/cli/run-protocol-prompts.ts` | open |
| G12 | A single-lane last stage never records the phase's Verify result | `src/cli/run-protocol.ts` | open |
| G13 | The worker's final message is not kept, so a quiet `unfinished` is hard to read | `src/core/run-result.ts` | open |
| G14 | A task that measures before and after (a timing criterion) cannot run in a lane | `src/prompts/tasks.md` | open |
| G15 | The supervisor started with `-NoNewWindow` ends with the session that started it | docs (start it in its own window) | open |

---

# First attempt — fleet-1 (failed)

The owner's verdict (2026-12-02): **failed**. A person did task work inside lanes (items 3–5 below) and restarted the supervisor (item 6), so the gate's "no manual start, order or merge" does not hold in spirit. The dogfood is re-run after the fixes, with no task work by a person; the re-run (fleet-2, above) replaced this run's fields.

- Fleet run id: fleet-1 (runs `037-adr-citation-severity.1`, `038-check-reports-decisions.1`)
- Runner: claude (verified: Windows, `>=2.1.332 <3.0.0`; see `verification/claude-windows.md`)
- Versions: Claude Code 2.1.334, Node 24.22.3, Windows 11; AmbyKit from `main` (#57, #58, #59 merged) and, from the second half on, the PR #60 build (`fix/continue-fleet-budget` at 6fb7cbb)
- Features: 037 `adr-citation-severity` (ADR dangling-citation severity) → 038 `check-reports-decisions` (`check` reports decision-record problems; 038:US-1 depends on 037:US-1)
- Result: failed (a person did task work in lanes and restarted the fleet 6 times; re-run after the fixes in #65)

### What the fleet did by itself

- Planned the order (038 waits for 037, story edge) and kept to it. Caps: 3 total, 2 per type. The run was attended (checkpoints waited for a person).
- Prepared every stage itself (`lane --next`): 037 in 8 lanes over 4 phases, 038 in 4 lanes over 2 phases. Sequential tasks ran as one serial lane, `[P]` tasks as parallel lanes.
- Ran a worker, a QA review and an architect review per lane, then committed and merged every lane into its feature branch. There were no manual merges.
- When 037 was done, merged 037's branch into 038's branch before 038's first lane, so 038 was built on 037's code (`danglingCitationLevel`).
- Opened the story checkpoints (037 phase-2, phase-3; 038 phase-1) and waited for the owner's approval each time.
- Review rounds worked as designed: QA failed 037 T010 twice on the old build (fixed by #58) and 038 lane-1-2 once (fixed by its worker in round 2).
- Totals: 12 lanes, 17 task events, about 57,000 reported tokens, about $7.19 (claude JSON results).

### Where a person stepped in

1. **Budgets.** The wall-clock meter ran while the run waited for a person. It ran first at a checkpoint (fixed in #59), then on a failed lane (fixed in PR #60). A continued fleet also ignored `--max-*`; PR #60 fixes that too. The budget was raised 120 → 240 → 360 minutes.
2. **Allowed commands.** 037 T033 (the full check) needed `node scripts/check-docs-sync.mjs`. The owner added it and `node dist/cli/index.js` to `fleet.allowedCommands` in `.amby/config.json`.
3. **Full-check tasks run by hand.** In both features the last task (037 T033, 038 T020) failed because the worker's tool was refused: first `PowerShell`, then `Glob` (probably outside the lane, which has no `dist/`). I ran the checks in the lane, ticked the task, recorded the Verify with `ambykit edit verify` and resumed. The run then reviewed and merged the lane.
4. **Trace citations.** Those checks found tests that `trace` did not count. In 037 (T011, T012), the IDs had no colon or sat at the end of the title. In 038 (T011), a test used `it.each`. I fixed the titles and the test shape in the lane; the reviews had passed them.
5. **A wrong `[P]` mark in 038.** T013 (a docs test) was parallel to T012 (the docs it tests). The lane-1-2 worker took on T013 after QA. I gave lane-1-3 the same content so both lanes merged cleanly.
6. **Restarts.** The fleet process was restarted 6 times: session ends, config changes, and once because a running fleet ignored `run resume` for a feature it had marked paused.

### Is this a pass?

031 T094 asks for "no manual start, order or merge". Start, order and every merge were the fleet's. But items 3–5 are a person doing task work inside lanes, and item 6 is a person restarting the supervisor. Two readings:

- **passed with interventions.** The gate's claim (one fleet built two dependent features, in order, with reviews and merges) held. The interventions were around tool permissions and task-list quality, and they are filed below as fixes.
- **failed.** Re-run the dogfood after the fixes below, with no task work by a person.

### Gaps found (to fix before `RUN_STABILITY` is flipped, 033 T072)

| # | Gap | Where | Status |
|---|---|---|---|
| G1 | A refused tool is recorded by name only; record the refused command or path | `src/core/run-result.ts` | fixed in #65 |
| G2 | A worker in a lane without `dist/` cannot run the CLI from the lane; full-check tasks fail on refused tools | runner flags / prompt / lane setup | open: the re-run records the refused command or path (G1) |
| G3 | A parallel last stage runs the whole phase Verify in each lane's review; run it once after the stage merges | `src/cli/run-protocol*.ts`, `run-merger.ts` | fixed in #65 |
| G4 | A running fleet does not pick up `run resume` for a feature it marked paused | `src/cli/run-fleet*.ts` | fixed in #65 |
| G5 | `/amby.tasks` marked a test of another task's output as `[P]`; `analyze` did not catch it | `src/prompts/tasks.md`, `analyze` | prompt fixed in #65; no `analyze` check |
| G6 | Reviews passed tests whose citations `trace` does not count; the worker/QA prompts should name the `NNN:FR-###:` title prefix and that `.each` is not read | `src/prompts/`, run prompts | fixed in #65 |
