---
feature: 040-lane-orders-sibling-readers
created: 2026-12-03
---

# Tests — lane runs a parallel task that reads a sibling's output in a later stage

> Test design, written by `/amby.tasks` before code. One case per acceptance criterion; machine-read by `ambykit analyze`.
> Case: `- [TC-###] [US-n#k] [FR-###, FR-###] auto — short name → expected outcome`
> `US-n#k` = the k-th acceptance bullet of story n (`US-n` alone = the story). `TC-###` = highest + 1, never reused or renumbered.
> Decision: `auto` by default. Manual only with a reason from the list: `manual:human-judgment`, `manual:external-system`,
> `manual:visual-check`, `manual:one-off`, and then add `; verify: <how>; record: <where the result goes>`.
> At most 15 cases per story (split the story otherwise). Name tests in code `NNN:FR-###: …` (qualified).
> Refresh: a case citing a changed criterion gets ` [stale]`; one whose criterion was removed gets ` [obsolete]` (never deleted).
> Skipped design: the file holds only `skipped: <reason>`.

## Cases

- [TC-001] [US-1#1] [FR-001, FR-003] auto — `[P]` T013 names T012's file → the next stage leaves T013 out; the plan says T013 waits for T012 and names the path
- [TC-002] [US-1#2] [FR-002] auto — T012 checked off after its stage merged → the next stage plans T013
- [TC-003] [US-1#3] [FR-001, FR-002] auto — T014 names T013's file, T013 names T012's → three stages in that order
- [TC-004] [US-1#4] [FR-004] auto — two `[P]` tasks name each other's file → the first-listed runs first, the other in the next stage, and the plan says so
- [TC-005] [US-1#5] [FR-005] auto — a phase with no such pair → the plan object equals today's (no `held` key)
- [TC-006] [US-1] [FR-003] auto — `lane --next --json` → `held` lists `{task, waitsFor, paths}`; absent with nothing held
- [TC-007] [US-1] [FR-001] auto — 038's pre-fix task list → T013 is held, then planned after T012 (SC-001)
- [TC-008] [US-1] [FR-002] auto — `ambykit run` with the fake runner → the reader's lane starts only after the owner's lane merged
- [TC-009] [US-1] [FR-001] auto — `isLastStageOfPhase` for the owner's lane → false while the reader is held (the reader's stage is last)
- [TC-010] [US-1] [FR-007] auto — held edges against 039 over the fixtures → held edges equal 039's `siblingReads` pairs (SC-003)
- [TC-011] [US-1] [FR-005] auto — every task list of this repository without a pair → stage plans unchanged (SC-002)
- [TC-012] [US-2#1] [FR-006] auto — one-shot `ambykit lane` on a phase with a pair → one warning line naming both tasks, the path and `--next`; lanes created; exit 0
- [TC-013] [US-2#2] [FR-006] auto — one-shot `ambykit lane` on a phase with no pair → output byte-identical to today
- [TC-014] [US-2] [FR-008] auto — the CLI reference → its `lane` and `run` sections mention the hold-back and the one-shot warning

## Uncovered

## Flags
