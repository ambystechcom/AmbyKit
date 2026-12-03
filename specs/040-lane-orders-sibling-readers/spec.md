---
format: 2
feature: 040-lane-orders-sibling-readers
title: lane runs a parallel task that reads a sibling's output in a later stage
branch: 040-lane-orders-sibling-readers
status: ready
created: 2026-12-03
stories:
  - id: US-1
    priority: P1
    status: draft
    depends-on: ["039:US-1"]
    blocked-by: []
  - id: US-2
    priority: P2
    status: draft
    depends-on: ["039:US-1"]
    blocked-by: []
---

# Spec — lane runs a parallel task that reads a sibling's output in a later stage

> WHAT and WHY only. No technology decisions (those belong in `plan.md`).
> Flag unknowns inline as `[NEEDS CLARIFICATION: …]` — never guess.
> Story priority, status and dependencies live in the frontmatter `stories:` list. Change a status with
> `ambykit edit status <feature> US-# <status>`.

Feature 039 makes `analyze` warn about a `[P]` task that names a file another `[P]` task of the same phase owns. A
warning does not stop `ambykit run`: its planner (`ambykit lane --next`) would still put the two tasks in parallel lanes,
and the reading lane would fail on a file that is not there yet (the 2.0 dogfood: 038's T013 and T012). This feature
makes the planner order such a task itself, so a run does not depend on a person having fixed the warning first.

## User scenarios & testing

### US-1 — the next stage leaves out a task that reads a sibling's output

As a developer running a feature with `ambykit run`, I want the stage planner to hold back a `[P]` task that names a
file another task of the same stage owns, and run it in a later stage once that task has merged, so that no lane works
against a file that does not exist yet.

- **Why this priority:** this is what makes the dogfood failure impossible in a run; 039 only warns.
- **Independent test:** in a phase with `[P]` T011, `[P]` T012 owning `docs/x.md` and `[P]` T013 naming `docs/x.md`,
  `ambykit lane <feature> --next` plans T011 and T012 only; after they merge, the next `--next` plans T013.

**Acceptance criteria**
- Given `[P]` T013 names a file `[P]` T012 owns in the same phase, When the next stage is planned, Then T013 is not in
  it, and the plan says T013 waits for T012 and why (the path).
- Given T012's stage has merged, When the next stage is planned, Then T013 is in it.
- Given T014 names T013's file and T013 names T012's file, When stages are planned, Then they run as three stages in
  that order.
- Given two `[P]` tasks each name the other's file, When the stage is planned, Then the one listed first in the task
  list runs first, the other in the next stage, and the plan says so.
- Given a phase with no such pair, When stages are planned, Then the plan is exactly what it is today.

### US-2 — preparing all parallel lanes at once names the pair

As a developer who prepares a phase's parallel lanes at once with `ambykit lane <feature>` (not `--next`), I want it to
tell me which lane would read another lane's output, so that I can use `--next` or fix the task list before the lanes
run.

- **Why this priority:** the one-shot mode is still supported, but `ambykit run` uses `--next`; a clear message is
  enough here.
- **Independent test:** run `ambykit lane <feature>` on the US-1 phase; the output names T013, T012, the path and
  suggests `--next`.

**Acceptance criteria**
- Given the US-1 phase, When `ambykit lane <feature>` prepares its lanes, Then it prints one line per pair naming both
  tasks and the path, and suggests `--next`, as a warning: the lanes are still prepared and the exit status is unchanged
  (owner decision, 2026-12-03, matching 039's warning level).
- Given a phase with no such pair, When `ambykit lane <feature>` runs, Then its output is unchanged.

## Requirements (EARS)

- FR-001  WHEN the next stage of a feature is planned, THE SYSTEM SHALL leave out of a parallel stage each task that
  names a path owned by another task of that stage, as 039 defines naming and owning (039:FR-002, 039:FR-008).
- FR-002  THE SYSTEM SHALL plan a task left out by FR-001 in a later stage, after the stage holding the owning task.
- FR-003  THE SYSTEM SHALL say, in the stage plan's output (and `--json` where the command has it), which task waits
  for which, and the path.
- FR-004  IF two tasks each name the other's file, THEN THE SYSTEM SHALL run the one listed first in the task list
  first and the other in a later stage, and say so.
- FR-005  WHILE a phase has no task that names a sibling's file, THE SYSTEM SHALL plan its stages exactly as before.
- FR-006  WHEN `ambykit lane <feature>` prepares a phase's parallel lanes at once and a pair exists, THE SYSTEM SHALL
  name each pair (both tasks and the path) and suggest `--next`, as a warning: it SHALL still prepare the lanes and
  SHALL NOT change its exit status because of the pair.
- FR-007  THE SYSTEM SHALL use 039's detection, not a second copy of the rule, so `analyze` and `lane` always agree on
  which pairs exist.
- FR-008  THE SYSTEM SHALL document the ordering in the `lane` and `run` sections of the CLI reference.

## Success criteria

- SC-001  On 038's task list as it was before the dogfood fix, `lane --next` plans T013 in a later stage than T012.
- SC-002  On every spec in this repository with no such pair, the stage plans are byte-identical to today's.
- SC-003  For every pair `analyze` reports (039), `lane --next` orders the two tasks; for every pair it orders,
  `analyze` reports it.

## Edge cases

- The owning task is not `[P]` (a serial task): stages already order it; nothing changes.
- The held-back task is the only open task of the phase after its owner merged: it runs alone as a stage.
- A task held back by FR-001 is also in a shared-file conflict: the existing conflict report is unchanged.
- A run continued after a stop (`--continue-run`): the plan is computed from the merged task list, so held-back tasks
  are planned the same way.

## Assumptions

- `ambykit run` plans every stage with `lane --next`, so US-1 covers runs and fleets.
- A later stage of the same phase is acceptable even when it means one more review round for that phase.
