---
feature: 039-parallel-reads-sibling-output
created: 2026-12-03
---

# Tests — analyze flags a parallel task that reads another parallel task's output

> Test design, written by `/amby.tasks` before code. One case per acceptance criterion; machine-read by `ambykit analyze`.
> Case: `- [TC-###] [US-n#k] [FR-###, FR-###] auto — short name → expected outcome`
> `US-n#k` = the k-th acceptance bullet of story n (`US-n` alone = the story). `TC-###` = highest + 1, never reused or renumbered.
> Decision: `auto` by default. Manual only with a reason from the list: `manual:human-judgment`, `manual:external-system`,
> `manual:visual-check`, `manual:one-off`, and then add `; verify: <how>; record: <where the result goes>`.
> At most 15 cases per story (split the story otherwise). Name tests in code `NNN:FR-###: …` (qualified).
> Refresh: a case citing a changed criterion gets ` [stale]`; one whose criterion was removed gets ` [obsolete]` (never deleted).
> Skipped design: the file holds only `skipped: <reason>`.

## Cases

- [TC-001] [US-1#1] [FR-001, FR-003, FR-004] auto — `[P]` T013 names a file `[P]` T012 owns → one warning naming T013, T012, the path and "order T013 after T012"; exit 0
- [TC-002] [US-1#2] [FR-002] auto — T012 owns the folder `docs/`, T013 names `docs/x.md` → the same warning
- [TC-003] [US-1#3] [FR-005] auto — the same task list in 1.x and v2 form → identical findings
- [TC-004] [US-1#4] [FR-006] auto — `analyze --json` → `lanes.reads` holds `{feature, phase, reader, owner, paths}`; the key is absent with no finding
- [TC-005] [US-1#1] [FR-001] auto — a list shaped like 038's before the dogfood fix, T013 naming `docs/cli-reference.md` → exactly one finding, T013 → T012 (SC-001, revised)
- [TC-006] [US-1] [FR-002] auto — a path in backticks, in plain text and with `./` → all match the declared path
- [TC-007] [US-1] [FR-003] auto — a reader naming two of one sibling's paths → one finding listing both paths
- [TC-008] [US-1] [FR-001] auto — two `[P]` tasks each naming the other's file → two findings
- [TC-009] [US-1] [FR-008] auto — `readsAmong` called with a set of tasks → the same pairs `siblingReads` reports for them
- [TC-010] [US-1] [FR-009] auto — the docs pages → the CLI reference names the warning and `lanes.reads`; the tasks page states the `[P]` rule
- [TC-011] [US-2#1] [FR-007] auto — the reading task is not `[P]` → no finding
- [TC-012] [US-2#2] [FR-007] auto — the two `[P]` tasks are in different phases → no finding
- [TC-013] [US-2#3] [FR-007] auto — a non-parallel task stands between the two `[P]` tasks → no finding
- [TC-014] [US-2#4] [FR-007] auto — a task names a path it owns itself → no finding
- [TC-015] [US-2#5] [FR-007] auto — the owner or the reader is checked off → no finding
- [TC-016] [US-2] [FR-001] auto — a named path no task owns → no finding
- [TC-017] [US-2] [FR-001] manual:human-judgment — `analyze` on this repository's specs → every sibling-read warning, if any, is a real parallel pair; verify: read each finding against its task list; record: the Phase 3 Verify result (SC-002)
- [TC-018] [US-2] [FR-001] manual:one-off — `analyze` time on this repository before and after, best of 5 → at most 10% slower; verify: time both builds; record: the Phase 4 Verify result (SC-003)

## Uncovered

## Flags
