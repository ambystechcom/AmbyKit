---
format: 2
feature: 040-lane-orders-sibling-readers
created: 2026-12-03
---

# Tasks — lane runs a parallel task that reads a sibling's output in a later stage

> Line format: `- [ ] [T###] [P?] [US#] description`
> `[x]` = done (source of truth for `ambykit dashboard`). `[P]` = parallelizable. `[US#]` = story tag.
> Each phase ends with one `yaml` block: `files:` maps each `T###` to its repo-relative paths (dirs end `/`, no globs; `[P]` tasks in a phase must not share or nest paths) and `verify:` holds the phase's `check:`. Change them with `ambykit edit files|verify`, never by hand.
> Gate: no user-story task starts until Foundational completes.
> Markers go last on the task line: `⚠ BLOCKED: <reason>` for a task that cannot proceed, `↪ DEVIATION: <note>` for a change from the plan. The glyph is optional (`BLOCKED:` works too); remove `⚠ BLOCKED:` when resolved.
> Run the phase's `check:` before the checkpoint, then record it: `ambykit edit verify <feature> <phase> --result=passed|failed|unverified [--why=<why>]` (shown as `✓ passed`, `✗ failed: <why>` or `? unverified`); a later run overwrites it.

## Phase 1 — Foundational  (blocks all feature work)

- [x] [T001] `nextStageTasks` holds back each reader that `readsAmong` (039) finds in a parallel stage, breaking a cycle in favour of the first-listed task; held tasks go to `rest`, and the result and `StagePlan` carry `held` (task, waits for, paths) only when non-empty — plan "Architecture"
- [x] [T002] Unit tests: a held reader, a chain of three, two tasks naming each other, a held task planned once its owner is checked, a serial stage unchanged, a phase without a pair returns today's object, `isLastStageOfPhase` agrees with the planner — 040:FR-001, FR-002, FR-004, FR-005, FR-007
```yaml
files:
  T001: ["src/core/lanes.ts"]
  T002: ["test/core/lanes-hold-back.test.ts"]
verify:
  check: "npm run typecheck && npx vitest run test/core/lanes-hold-back.test.ts test/core/lanes.test.ts"
```

## Phase 2 — User story US-1  (priority: P1)

- [x] [T010] [US1] `createNextStage` and `ambykit lane --next` report each held task (one line: which task it waits for and the path) and add `held` to `--json` only when non-empty — 040:FR-003
- [x] [T011] [P] [US1] CLI tests: 038's pre-fix task list through `lane --next --dry-run --json` holds T013 back, and plans it after T012 is checked; the text line names T013, T012 and the path — 040:FR-001, FR-002, FR-003, SC-001
- [x] [T012] [P] [US1] Run test with the fake runner: `ambykit run` builds such a pair in two stages, the reader's lane starting only after the owner's lane merged — 040:FR-002
- **Checkpoint:** US-1 is demoable: `ambykit lane --next` on 038's pre-fix list plans T013 after T012.
```yaml
files:
  T010: ["src/cli/lane.ts"]
  T011: ["test/cli/lane-next-hold-back.test.ts", "test/fixtures/hold-back/"]
  T012: ["test/cli/run-hold-back.test.ts"]
verify:
  check: "npm run typecheck && npx vitest run test/cli/lane-next-hold-back.test.ts test/cli/run-hold-back.test.ts test/cli/run-stages.test.ts"
  result: passed
```

## Phase 3 — User story US-2  (priority: P2)

- [x] [T020] [US2] One-shot `ambykit lane <feature>` prints a warning per pair among the phase's `[P]` tasks (both tasks, the path, a `--next` hint), still prepares the lanes and keeps its exit status — 040:FR-006
- [x] [T021] [P] [US2] CLI tests for the one-shot warning: the pair is named, the lanes exist, exit 0; a phase without a pair prints exactly today's output — 040:FR-006
- [x] [T022] [P] [US2] Docs: the `ambykit lane` and `ambykit run` sections of the CLI reference describe the hold-back and the one-shot warning; a changelog line under Unreleased — 040:FR-008
- [x] [T023] [US2] Docs test: the CLI reference's `lane` and `run` sections mention the hold-back and the warning — 040:FR-008
- **Checkpoint:** US-2 is demoable: one-shot `ambykit lane` names the pair and still prepares its lanes.
```yaml
files:
  T020: ["src/cli/lane.ts"]
  T021: ["test/cli/lane-oneshot-sibling-reads.test.ts"]
  T022: ["docs/cli-reference.md", "CHANGELOG.md"]
  T023: ["test/docs-lane-hold-back.test.ts"]
verify:
  check: "npx vitest run test/cli/lane-oneshot-sibling-reads.test.ts test/docs-lane-hold-back.test.ts && node scripts/check-docs-sync.mjs"
```

## Phase 4 — Polish

- [ ] [T030] [P] Repo test: for every `specs/*/tasks.md` of this repository without a sibling-read pair, the stage plans are the same with and without the hold-back — 040:SC-002
- [ ] [T031] [P] Agreement test: over the hold-back fixtures, every pair 039's `siblingReads` reports is a held edge and every held edge is such a pair — 040:FR-007, SC-003
- [ ] [T032] Full gate: `npm run typecheck`, `npm test`, `node scripts/check-docs-sync.mjs`, `ambykit analyze` (no new error), `ambykit trace 040` covers FR-001 to FR-008
```yaml
files:
  T030: ["test/core/lanes-hold-back-repo.test.ts"]
  T031: ["test/core/lanes-hold-back-agree.test.ts"]
  T032: ["specs/040-lane-orders-sibling-readers/tasks.md"]
verify:
  check: "every command in T032 passes; `ambykit trace 040` reports full coverage"
```
