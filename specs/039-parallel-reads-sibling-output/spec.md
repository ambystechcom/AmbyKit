---
format: 2
feature: 039-parallel-reads-sibling-output
title: analyze flags a parallel task that reads another parallel task's output
branch: 039-parallel-reads-sibling-output
status: ready
created: 2026-12-02
stories:
  - id: US-1
    priority: P1
    status: draft
    depends-on: []
    blocked-by: []
  - id: US-2
    priority: P2
    status: draft
    depends-on: [US-1]
    blocked-by: []
---

# Spec — analyze flags a parallel task that reads another parallel task's output

> WHAT and WHY only. No technology decisions (those belong in `plan.md`).
> Flag unknowns inline as `[NEEDS CLARIFICATION: …]` — never guess.
> Story priority, status and dependencies live in the frontmatter `stories:` list. Change a status with
> `ambykit edit status <feature> US-# <status>`.

Two `[P]` tasks of one phase run at the same time, in separate lanes. If one of them tests or reads a file the other
writes, it runs against a file that is not there yet. In the 2.0 dogfood, 038's T013 (a test of the docs) was marked
`[P]` next to T012 (the docs it tests); its lane could not pass until a person copied the other lane's work in.
`/amby.tasks` now tells the assistant not to do this, but nothing checks it. `ambykit analyze` already checks that
parallel tasks do not share files; it does not see a task that only *names* another task's file.

## User scenarios & testing

### US-1 — analyze reports a parallel task that names a sibling's file

As a developer about to run a feature's tasks in parallel lanes, I want `ambykit analyze` to report a `[P]` task whose
description names a file that another `[P]` task of the same phase owns, so that I fix the task list before a lane
fails on a file that does not exist yet.

- **Why this priority:** this is the failure the dogfood hit; a broken parallel stage costs a lane run and a person's
  time, while fixing the task list first costs one edit.
- **Independent test:** run `analyze` on a feature whose phase has `[P]` T012 owning `docs/x.md` and `[P]` T013 whose
  description names `docs/x.md`; the report names T013, T012 and `docs/x.md`.

**Acceptance criteria**
- Given a phase where `[P]` T013's description names `docs/x.md` and `[P]` T012 owns `docs/x.md`, When `analyze` runs,
  Then it reports T013 reading T012's output, naming both tasks and the path, and says how to fix it (order T013 after
  T012). The finding is a warning: `analyze` still exits 0 when nothing else is wrong.
- Given `[P]` T012 owns the folder `docs/`, When `[P]` T013's description names `docs/x.md`, Then the same is reported.
- Given the feature's task list is in either task format AmbyKit reads (1.x or v2), When `analyze` runs, Then the
  report is the same.
- Given `analyze --json`, When the problem is found, Then the machine-readable output carries the same finding with
  both task IDs and the path.

### US-2 — no report where the tasks do not run together

As a developer, I want no finding when the two tasks cannot run at the same time, so that `analyze` stays quiet on
task lists that are already correct.

- **Why this priority:** a check that cries wolf gets ignored; it must hold on the repository's own specs before it is
  trusted.
- **Independent test:** run `analyze` on the repository's own specs (none of which runs such a pair in parallel any
  more, 038 aside) and on fixtures for each case below; no finding is reported.

**Acceptance criteria**
- Given the reading task is not `[P]`, When `analyze` runs, Then nothing is reported for the pair.
- Given the two `[P]` tasks are in different phases, When `analyze` runs, Then nothing is reported.
- Given a non-parallel task stands between the two `[P]` tasks in the same phase (so they run in different stages),
  When `analyze` runs, Then nothing is reported.
- Given a task's description names a path it owns itself, When `analyze` runs, Then nothing is reported.
- Given the named path is owned by a task that is already checked off, When `analyze` runs, Then nothing is reported.

## Requirements (EARS)

- FR-001  WHEN `analyze` runs, THE SYSTEM SHALL report each open `[P]` task whose description names a path owned by
  another open `[P]` task that would run at the same time (same phase, no non-parallel task between them).
- FR-002  THE SYSTEM SHALL treat a path as owned by a task when it is one of the task's paths, or lies under a folder
  that is one of the task's paths.
- FR-003  THE SYSTEM SHALL name in each report the reading task, the owning task, the path, and the fix: order the
  reading task after the owning task.
- FR-004  THE SYSTEM SHALL report the problem as a warning: it SHALL NOT by itself change `analyze`'s exit status
  (owner decision, 2026-12-03).
- FR-005  THE SYSTEM SHALL give the same result for a task list in the 1.x and the v2 task format.
- FR-006  THE SYSTEM SHALL carry each finding in `analyze --json` in the existing issue shape, with both task IDs and
  the path.
- FR-007  IF the reading task is not `[P]`, the tasks are in different phases or stages, the path is the task's own,
  or either task is checked off, THEN THE SYSTEM SHALL NOT report the pair.
- FR-008  THE SYSTEM SHALL expose the detection so that other commands can find the same pairs without repeating the
  rule (feature 040 uses it).
- FR-009  THE SYSTEM SHALL document the check where `analyze`'s checks are documented.

## Success criteria

- SC-001  On a task list shaped like 038's before the dogfood fix (T013 `[P]` beside T012), with T013 naming
  `docs/cli-reference.md` as `/amby.tasks` now writes a test of a file, `analyze` reports exactly one finding: T013 names
  T012's file. (Revised 2026-12-04, owner decision: 038's real T013 named the document only by its title, which the
  rule cannot see; see Edge cases.)
- SC-002  On every spec in this repository today, the check reports no finding it should not (every finding, if any,
  is a real parallel pair a person confirms).
- SC-003  `analyze` on the repository's specs takes no more than 10% longer with the check than without it.

## Edge cases

- A description names a path in backticks, in plain text, or with `./` in front: all count as the same path.
- A description names a path that no task owns: nothing is reported (that is not this check's concern).
- A description names several sibling paths: one finding per (reading task, owning task) pair, listing the paths.
- Two `[P]` tasks each name the other's file: two findings.
- A task with no paths at all: it owns nothing, and its description can still name a sibling's path.
- A task that names a sibling's file only by a title ("the CLI reference", as 038's real T013 did) is not detected:
  only a named path is. The `/amby.tasks` rule against such `[P]` pairs covers that case when the list is written.

## Assumptions

- A task's description is the text of its task line (and of its continuation lines, if the format has them); paths in
  other files (plan, tests) are not read.
- Naming a path is a strong enough signal that a task reads it; a task that only mentions a sibling's file in passing
  is rare and is fixed the same way (by ordering).
- Feature 040 builds on FR-008 to keep such pairs out of the same parallel stage in `ambykit lane`.
