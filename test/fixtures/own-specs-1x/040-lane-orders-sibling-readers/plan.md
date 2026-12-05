---
feature: 040-lane-orders-sibling-readers
status: draft
created: 2026-12-03
---

# Implementation Plan — lane runs a parallel task that reads a sibling's output in a later stage

> The HOW. Reference spec by ID — do not restate it. No `ui.md`: the feature is CLI output only.
> Depends on 039: `readsAmong` from `src/core/sibling-reads.ts` (039:FR-008).

## Technical context

- **Stack:** TypeScript (ESM, NodeNext), Node ≥ 22, Vitest. No new dependency.
- **Key code:** `src/core/lanes.ts` — `nextStageTasks` (the one place a stage is formed), `planNextStage`,
  `isLastStageOfPhase`, `planLanes`; `src/cli/lane.ts` — `createNextStage`, `LaneCommand.next` / `create` (text and
  `--json`); `src/cli/run-stages.ts` (`ambykit run` prepares each stage through `createNextStage`).
- **Constraints:**
  - One rule, one place: the hold-back lives inside `nextStageTasks`, so `planNextStage`, `isLastStageOfPhase` (which
    decides whether a lane's reviewers get the phase's Verify line, and the G3 merged-code check) and `ambykit run`
    all see the same stages (Principle 2, FR-007).
  - Plans without a pair stay byte-identical (FR-005, SC-002; Principle 7).
  - Tests named `040:FR-###:` in a plain `it` (Principle 5).

## Architecture

```
nextStageTasks(tasks, done)
   stage  = first run of consecutive open tasks of the lowest open phase (today's rule)
   if the stage is parallel:
      edges = readsAmong(stage)                     ← 039, reader → owner
      break cycles: in each cycle, drop the out-edges of the member listed first (FR-004)
      held  = readers that still have an out-edge   (transitively: a reader of a held task is held too)
      stage = stage − held;  rest = held + rest      (held tasks run in a later stage of the same phase)
   return { phase, kind, stage, rest, held: [{ task, waitsFor, paths }] }

planNextStage  → StagePlan gains `held` (absent when empty)
createNextStage / lane --next → one line per held task; `--json` gains `held` (absent when empty)
planLanes (one-shot `ambykit lane`) → readsAmong over the phase's [P] tasks → warning lines, lanes still created
```

- **Why held tasks go to `rest`:** the next `--next` call recomputes from the merged `tasks.md`; the owner is then
  checked off, so the reader no longer has an edge and joins the next stage (FR-002, US-1 criterion 2). A chain resolves
  one link per stage (US-1 criterion 3).
- **Held tasks keep their lane-less state:** nothing is written for them; a continued run recomputes the same plan
  (spec edge case "continued run").
- **Messages:**
  - `lane --next`: `  T013 waits for T012 (it names \`docs/x.md\`); it runs in a later stage.`
  - `lane` (one-shot), warning: `Phase 2: T013 names \`docs/x.md\`, which T012 writes; they run in parallel lanes. Use
    \`ambykit lane <feature> --next\` to run T013 after T012.` Exit status unchanged (FR-006).

## Phased approach

- **Phase 0 — Research:** none. Stage forming, `isLastStageOfPhase` and the run's use of `createNextStage` were read
  for this plan; 039 provides the detection.
- **Phase 1 — Foundation:** hold-back in `nextStageTasks` + `held` on `StagePlan`, with unit tests (FR-001, FR-002,
  FR-004, FR-005, FR-007) and the `isLastStageOfPhase` consistency test.
- **Phase 2 — US-1:** `createNextStage`/`lane --next` text and `--json`, the SC-001 fixture (038's pre-fix list) through
  the CLI, a two-stage run test through `ambykit run` fakes (FR-003).
- **Phase 3 — US-2:** one-shot `ambykit lane` warning (FR-006); docs (FR-008); SC-002 and SC-003 checks.

## Requirement mapping

| Requirement | How it's satisfied |
|---|---|
| FR-001 | `nextStageTasks` removes readers found by `readsAmong(stage)` from a parallel stage |
| FR-002 | held tasks are put in `rest`; recomputed after the owner merges |
| FR-003 | `held` on `StagePlan` and `NextStageResult`; text line per held task; `--json` key `held` only when non-empty |
| FR-004 | cycle break: the first-listed member keeps its place, the others are held |
| FR-005 | with no edge, `nextStageTasks` returns exactly today's object (no `held` key) |
| FR-006 | `LaneCommand.create`: `readsAmong` over the phase's planned `[P]` tasks → `this.warn` lines; lanes created as before |
| FR-007 | only `readsAmong` decides a pair; no path matching in 040's code |
| FR-008 | `docs/cli-reference.md` (`ambykit lane`, `ambykit run`) and a changelog line |
| US-1 | Phases 1–2 |
| US-2 | Phase 3 |
| SC-001 | fixture: 038's pre-fix `tasks.md` → `lane --next --dry-run --json` shows T013 held, then planned after T012 is checked |
| SC-002 | test over every `specs/*/tasks.md` in the repo: `planNextStage` with and without the hold-back gives equal plans where `siblingReads` finds no pair |
| SC-003 | test: for fixtures with pairs, every pair from `siblingReads` (039) is a held edge, and every held edge is a pair |

## Risks & decisions

- **Import cycle.** `sibling-reads.ts` imports `normalizePath` from `lanes.ts`, and `lanes.ts` will import `readsAmong`.
  Both export only functions used at call time, so the ESM cycle is safe; if it ever bites, move `normalizePath` and
  `overlaps` to a small `paths.ts`.
- **Review scope shift.** Holding a task back changes which lane is the phase's last stage. Because the rule sits in
  `nextStageTasks`, `isLastStageOfPhase` agrees with the planner; a test pins it.
- **Run cost.** A held task adds a stage (one more worker and review round). Accepted in the spec's Assumptions.
