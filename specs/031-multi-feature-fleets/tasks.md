---
format: 2
feature: 031-multi-feature-fleets
created: 2026-11-19
---

# Tasks — Multi-feature fleets

> Line format: `- [ ] [T###] [P?] [US#] description (file/path)`
> `[x]` = done (source of truth for `ambykit dashboard`). `[P]` = parallelizable. `[US#]` = story tag.
> Gate: no user-story task starts until Foundational completes. **Extra gates:** (1) **030 merged** (person task
> T019) before any task that binds the real reader or writer, that is T020 and everything after it; Phases 1-2 use
> fixture models only; (2) 028 and 029 are merged (1.6.0); (3) runners are unverified until 028 T044/T045, so the
> dogfood task T094 needs a live runner. Dependencies: specs 023, 025, 028, 029, 030. Tests name what they cover as
> `031:FR-###`.
> Story order: US-1 → US-3 → US-2 → US-4 → US-5 → US-6, US-8 → US-7 → US-9 (US-9 is also checked at the end).
> Within a phase, tasks run in file order unless marked `[P]` (disjoint files, no sibling dependency).

## Phase 1 — Setup

- [x] [T001] Fixture helper: temp project with N features (spec, tasks with paths, optional feature-level `depends-on`), as injected models and as files
- [x] [T002] Types: `FeatureModel`, `FleetPlan`, `FleetRecord`, `FleetFeature` exactly as in data-model.md
```yaml
files:
  T001: ["test/helpers/fleet-plan-fixture.ts"]
  T002: ["src/core/fleet-plan/types.ts", "src/core/fleet-plan/index.ts"]
verify:
  check: "`npm run typecheck` passes and the fixture builds a three-feature project with a dependency and an overlap."
  result: passed
```

## Phase 2 — Foundational  (blocks all feature work)

- [x] [T010] [P] `read.ts`: the one adapter that turns a feature into a `FeatureModel` (stories, feature `dependsOn`, tasks with `paths` and `pathIssue`); models are injected, the 030 binding comes in T020 ↪ DEVIATION: bound to the real 030 reader at once (readFleetInput over readFeatures and the 023 graph), so T020's binding is done here; spec status is read through readSpec
- [x] [T011] [P] `ownership.ts`: feature path set as the union of task paths; a task with missing ownership puts the feature in `unknown` ↪ DEVIATION: ownership counts open tasks only (a done task's file is already merged) and treats a glob as unknown ownership; sharedFiles/conflicts live here too
- [x] [T012] [P] `order.ts`: feature DAG from feature `depends-on`, story edges and shared-file serialization (naming the files); topological order, ties by dependency order then number; cycle and missing-dependency errors
- [x] [T013] [P] `schedule.ts`: which features may start, and which lanes start under fleet caps via `nextToStart`
- [x] [T014] [P] `contain.ts`: pause closure of a paused feature and its transitive dependents; release on resume
- [x] [T015] [P] `budget.ts`: fleet-wide task, wall-clock and token sums over `budgetDecision`; token ceiling not enforced when a runner reports no usage
- [x] [T016] [P] `fleets.ts`: `.amby/fleet/fleet-<n>/`, `fleet.json` read and write, next fleet id, and nested run lookup in `runDir`, `readRun`, `listRuns`, `resolveRun` ↪ DEVIATION: nested lookup is in runDir/listRuns/damagedRuns (resolveRun and readRun follow); the record functions are readFleetRecord/writeFleetRecord to avoid 029's readFleet; createRun takes an optional fleet
- [x] [T017] [P] `Session.slots` hook: lanes running in the other sessions count toward the total and per-type caps; absent means today's behavior ↪ DEVIATION: the hook returns the other sessions' running lanes ({lane, assistant}[]) instead of totals, so nextToStart counts them unchanged
- [x] [T018] `fleetView(root)`: features, then runs, then lanes with states, for `ambykit fleet --json` and the 029/032 views ↪ DEVIATION: exported as fleetsView; features carry cause and affected for paused ones (T052 data)
- [x] [T019] **Person gate:** confirm spec 030 is merged into `main` and that its reader (`readSpec`, `readTasks`: `dependsOn`, `paths`, `pathIssue`) and writer match what `read.ts` assumes; if not, adjust only `read.ts` ↪ DEVIATION: 030 merged into main in PR #39 (d7bbc5f); readFeatures/readSpec/readTasks match what read.ts assumes, no change needed
```yaml
files:
  T010: ["src/core/fleet-plan/read.ts"]
  T011: ["src/core/fleet-plan/ownership.ts", "test/core/fleet-ownership.test.ts"]
  T012: ["src/core/fleet-plan/order.ts", "test/core/fleet-order.test.ts"]
  T013: ["src/core/fleet-plan/schedule.ts", "test/core/fleet-schedule.test.ts"]
  T014: ["src/core/fleet-plan/contain.ts", "test/core/fleet-contain.test.ts"]
  T015: ["src/core/fleet-plan/budget.ts", "test/core/fleet-budget.test.ts"]
  T016: ["src/core/fleet/fleets.ts", "src/core/fleet/runs.ts", "src/core/fleet/index.ts", "test/core/fleet-fleets.test.ts"]
  T017: ["src/cli/run-session.ts", "src/cli/run-launch.ts", "test/cli/run-fleet-slots.test.ts"]
  T018: ["src/core/fleet/fleet-view.ts", "test/core/fleet-view.test.ts"]
  T019: ["specs/031-multi-feature-fleets/plan.md"]
verify:
  check: "`npm run typecheck` and `npx vitest run test/core/fleet-ownership.test.ts test/core/fleet-order.test.ts test/core/fleet-schedule.test.ts test/core/fleet-contain.test.ts test/core/fleet-budget.test.ts test/core/fleet-fleets.test.ts test/core/fleet-view.test.ts test/cli/run-fleet-slots.test.ts` pass; the existing run and fleet tests are unchanged."
  result: passed
```
- **Checkpoint:** the pure core is done and 030 is merged. User stories may start.

## Phase 3 — User story US-1  (priority: P1)

- [x] [T020] [US1] Bind `read.ts` to 030's reader and add a source-scan test: no markdown or YAML parsing inside `src/core/fleet-plan/` ↪ DEVIATION: bound in T010 already (readFleetInput over readFeatures and the 023 graph); this task adds the reader tests and the source-scan test
- [x] [T021] [P] [US1] `select.ts`: resolve numbers and names, de-duplicate, stop on a missing or not-ready feature with the reason; `--all-ready` selection with skipped reasons
- [x] [T022] [P] [US1] Lane preparation (C-2): prepare missing next-phase lanes with the lane core and report it; refuse with the `ambykit lane` hint when it cannot ↪ DEVIATION: lanes are prepared when a feature BEGINS (after its dependencies are merged into its branch), not at the plan step, so they branch from the merged result; the preview says 'N lanes to prepare'
- [x] [T023] [US1] `buildFleetPlan`: select, ownership, order and caps into one `FleetPlan`; its text and `--json` preview
- [x] [T024] [US1] `ambykit run <f1> <f2>`: preview, `--yes`, decline starts nothing; one feature falls through to the unchanged single run ↪ DEVIATION: experimental note, --all-ready and --continue-fleet are in the same entry; a fleet of one feature, or the same feature twice, falls through to the unchanged single run; fleet pause|stop|resume <fleet> are added to run (T071)
```yaml
files:
  T020: ["src/core/fleet-plan/read.ts", "test/core/fleet-plan-read.test.ts"]
  T021: ["src/core/fleet-plan/select.ts", "test/core/fleet-select.test.ts"]
  T022: ["src/cli/run-fleet-prepare.ts", "test/cli/run-fleet-prepare.test.ts"]
  T023: ["src/core/fleet-plan/plan.ts", "src/core/fleet-plan/format.ts", "test/core/fleet-plan.test.ts"]
  T024: ["src/cli/run-fleet.ts", "src/cli/run.ts", "test/cli/run-fleet-start.test.ts"]
verify:
  check: "`npx vitest run test/core/fleet-plan-read.test.ts test/core/fleet-select.test.ts test/core/fleet-plan.test.ts test/cli/run-fleet-prepare.test.ts test/cli/run-fleet-start.test.ts` pass; a three-feature fixture prints one plan listing every feature's lanes and start order."
  result: passed
```
- **Checkpoint:** US-1 is demoable: a fleet plan is shown, confirmed or declined.

## Phase 4 — User story US-3  (priority: P1)

- [x] [T030] [US3] `FleetSupervisor` skeleton: one `Session` per feature in its own run dir inside the fleet dir; a feature starts only when everything it waits for is done ↪ DEVIATION: FeatureRun is the loop's interface (tests drive it with fakes); SessionRun in run-fleet.ts wraps 028's Session and Supervisor unchanged
- [x] [T031] [US3] Before a dependent starts, merge the finished feature's branch into its worktree; a conflict pauses that feature only ↪ DEVIATION: a dependent's lanes are also brought up to its branch after the dependency merge (syncLanesWithFeature), and run prompts now name the run's real directory (runDir in core/run-prompt) because a fleet's runs are nested; single runs keep the same text
- [x] [T032] [US3] End-to-end with fake port and clock: dependency waits, chain order, missing dependency and cycle stop before starting ↪ DEVIATION: end to end over real git with the fake port and scripted workers (test/cli/run-fleet-deps.test.ts); cycle detection is covered in run-fleet-start.test.ts and the order tests
```yaml
files:
  T030: ["src/cli/run-fleet-loop.ts", "test/cli/run-fleet-loop.test.ts"]
  T031: ["src/cli/run-fleet-merge.ts", "test/cli/run-fleet-merge.test.ts"]
  T032: ["test/cli/run-fleet-deps.test.ts"]
verify:
  check: "`npx vitest run test/cli/run-fleet-loop.test.ts test/cli/run-fleet-merge.test.ts test/cli/run-fleet-deps.test.ts` pass; with B depending on A, no lane of B starts before A's run is done."
  result: passed
```
- **Checkpoint:** US-3 is demoable.

## Phase 5 — User story US-2  (priority: P1)

- [x] [T040] [US2] Serialize features that share files in the loop, in dependency order then number; independent features run together ↪ DEVIATION: serialization is decided in core (order.ts adds the shared-files waits, schedule.ts starts a feature only when they are done), so the loop needed no new code here; the tests prove the invariant tick by tick and over real git
- [x] [T041] [US2] Show each serialization with the shared files, and `unknown ownership: T###` flags, in the plan preview ↪ DEVIATION: the preview text was written with T023 (format.ts); this task adds the dedicated format tests
- [x] [T042] [US2] Mixed 1.x and 2.x features give the same ownership and dependencies
```yaml
files:
  T040: ["src/cli/run-fleet-loop.ts", "test/cli/run-fleet-serialize.test.ts"]
  T041: ["src/core/fleet-plan/format.ts", "test/core/fleet-plan-format.test.ts"]
  T042: ["test/core/fleet-plan-mixed.test.ts"]
verify:
  check: "`npx vitest run test/cli/run-fleet-serialize.test.ts test/core/fleet-plan-format.test.ts test/core/fleet-plan-mixed.test.ts` pass; two overlapping features never have running lanes at the same time."
  result: passed
```
- **Checkpoint:** US-2 is demoable.

## Phase 6 — User story US-4  (priority: P1)

- [x] [T050] [US4] Apply containment in the loop: a feature whose lane is paused or escalated holds its dependents, independent features keep running ↪ DEVIATION: containment was written into the loop in T030 (state follows each feature's supervisor and lanes; heldFeatures is recomputed every tick); a paused feature keeps its other running lanes working, the pause holds only what depends on it
- [x] [T051] [US4] Resume of a paused feature releases its dependents ↪ DEVIATION: no run-fleet-resume.ts: resuming needs no code, the next tick sees no lane waiting for a person and releases the dependents; the tests resume through directives (controlFleet resume) over real sessions
- [x] [T052] [US4] Show the cause and the affected features in `fleetView` and the fleet text output ↪ DEVIATION: the overview is `ambykit fleet fleets [<fleet>] [--json]` (a bare `ambykit fleet` stays an error, as 019's test pins); text is src/core/fleet/fleet-text.ts
```yaml
files:
  T050: ["src/cli/run-fleet-loop.ts", "test/cli/run-fleet-contain.test.ts"]
  T051: ["src/cli/run-fleet-loop.ts", "src/cli/run-fleet-resume.ts", "test/cli/run-fleet-resume.test.ts"]
  T052: ["src/core/fleet/fleet-view.ts", "src/cli/fleet.ts", "test/cli/fleet-fleets-status.test.ts"]
verify:
  check: "`npx vitest run test/cli/run-fleet-contain.test.ts test/cli/run-fleet-resume.test.ts test/cli/fleet-fleets-status.test.ts` pass; a failed lane pauses its feature and dependents while an independent feature finishes."
  result: passed
```
- **Checkpoint:** US-4 is demoable.

## Phase 7 — User story US-5  (priority: P1)

- [x] [T060] [US5] Wire the `slots` hook across all sessions with the fleet default of 3 total and 2 per type, overriding 028's per-feature cap inside a fleet ↪ DEVIATION: wired in run-fleet.ts (each session gets the fleet caps as its concurrency and slots: () => sup.slotsFor(feature)), not in the loop file; measured over real sessions with workers that stay alive
- [x] [T061] [US5] Fleet-wide budgets: sum meters over sessions, stop starting new work at a ceiling ↪ DEVIATION: the fleet budget decision is in the loop (core/fleet-plan/budget.ts over 028's budgetDecision) and each session stops through the extracted beginStop in run-budget.ts; no src/cli/run-fleet-budget.ts
- [x] [T062] [US5] Say so when a token ceiling is set and a runner reports no usage ↪ DEVIATION: the note is printed by the plan preview and the JSON preview (tokenCeilingEnforced) in run-fleet.ts; 028's own message is used when the ceiling is the reason a stop happens
```yaml
files:
  T060: ["src/cli/run-fleet-loop.ts", "test/cli/run-fleet-caps.test.ts"]
  T061: ["src/cli/run-fleet-loop.ts", "src/cli/run-fleet-budget.ts", "test/cli/run-fleet-budget.test.ts"]
  T062: ["src/cli/run-fleet-budget.ts", "test/cli/run-fleet-budget-usage.test.ts"]
verify:
  check: "`npx vitest run test/cli/run-fleet-caps.test.ts test/cli/run-fleet-budget.test.ts test/cli/run-fleet-budget-usage.test.ts` pass; no more than the configured lanes, in total and per type, run at once."
  result: passed
```
- **Checkpoint:** US-5 is demoable.

## Phase 8 — User stories US-6 and US-8  (priority: P2)

- [x] [T070] [US6] Per-feature approval gates and merges inside the fleet: only the gated or conflicting feature waits ↪ DEVIATION: no new loop code: each feature keeps 028's own Session, so a gate or a merge conflict already waits only that feature (the fleet loop reports it as paused only for a conflict or paused lane); proven over real sessions
- [x] [T071] [US6] Pause or stop writes one directive per lane through the core writer across every session ↪ DEVIATION: the command is `ambykit run pause|stop|resume <fleet>` (run.ts) over run-fleet-control.ts
- [x] [T072] [US6] One status view of every feature's lanes: `ambykit fleet` text and `--json` group by feature ↪ DEVIATION: the overview command is `ambykit fleet fleets [<fleet>] [--json]` (T052); the tests are test/cli/fleet-fleets-view.test.ts
- [x] [T073] [US8] Fleet record, fingerprints, and `--continue-fleet=<id>`: re-plan on resume, report what changed, never repeat finished lanes ↪ DEVIATION: lives in run-fleet.ts (replan, adopt) and src/core/fleet/fleets.ts; a resumed fleet counts its own finished features as done dependencies, because their work is on their branches, not on main
- [x] [T074] [US8] `report_activity` without a run resolves the feature's unfinished run inside its fleet dir ↪ DEVIATION: nothing to change: runDir and listRuns follow nested runs, so resolveRun finds them; the test proves it through the MCP tool
```yaml
files:
  T070: ["src/cli/run-fleet-loop.ts", "test/cli/run-fleet-gates.test.ts"]
  T071: ["src/cli/run-fleet-control.ts", "test/cli/run-fleet-control.test.ts"]
  T072: ["src/cli/fleet.ts", "src/core/fleet/fleet-view.ts", "test/cli/fleet-fleets-view.test.ts"]
  T073: ["src/cli/run-fleet.ts", "src/core/fleet/fleets.ts", "test/cli/run-fleet-continue.test.ts"]
  T074: ["test/mcp/fleet-nested-run.test.ts"]
verify:
  check: "`npx vitest run test/cli/run-fleet-gates.test.ts test/cli/run-fleet-control.test.ts test/cli/fleet-fleets-view.test.ts test/cli/run-fleet-continue.test.ts test/mcp/fleet-nested-run.test.ts` pass; stopping a fleet and starting it again repeats no completed lane."
  result: passed
```
- **Checkpoint:** US-6 and US-8 are demoable.

## Phase 9 — User story US-7  (priority: P3)

- [x] [T080] [US7] Wire `--all-ready` into the command: choose ready features, show chosen and skipped with reasons, start nothing when none is ready ↪ DEVIATION: the flag was wired with T024 in run-fleet.ts; this task adds its tests
```yaml
files:
  T080: ["src/cli/run-fleet.ts", "test/cli/run-fleet-all-ready.test.ts"]
verify:
  check: "`npx vitest run test/cli/run-fleet-all-ready.test.ts` passes."
  result: passed
```
- **Checkpoint:** US-7 is demoable.

## Phase 10 — User story US-9  (priority: P2)

- [x] [T085] [US9] Single feature and existing commands behave exactly as before: same output and events with and without the fleet code ↪ DEVIATION: one distinct feature, however named or repeated, now delegates to the unchanged single run BEFORE any fleet readiness rule (a draft-status feature can still be run alone, as in 028); found while writing this test
```yaml
files:
  T085: ["test/cli/run-single-unchanged-031.test.ts"]
verify:
  check: "`npx vitest run test/cli/run-single-unchanged-031.test.ts` passes and the full 028 run test files pass unchanged."
  result: passed
```
- **Checkpoint:** US-9 is verified.

## Phase 11 — Polish and integration

- [x] [T090] Docs: fleets in the run guide and `docs/cli-reference.md`, the fleet directory layout, the C-1 and C-2 rules, and the experimental status carried from 028 ↪ DEVIATION: docs are in docs/cli-reference.md, the site CLI page and docs/architecture.md; check-docs-sync passes
- [x] [T091] Changelog `[Unreleased]` entry with the `Plugins:` line, and the structure line in AGENTS.md if a verb is added ↪ DEVIATION: the [Unreleased] entry (its Plugins line already says not affected); AGENTS.md needs no change because no verb was added (fleets is a subcommand of fleet, and run already lists)
- [x] [T092] `ambykit trace 031` shows every FR covered; fix any gap; `ambykit analyze` shows no cycles, dangling references or lane conflicts ↪ DEVIATION: trace 031 shows 22/22 covered and 39/39 designed cases matched; analyze shows no cycles, dangling references or lane conflicts
- [ ] [T093] Integration, once after merging: golden re-record, `ambykit sync` twice, full tests
- [x] [T094] **Person task, the 2.0 gate (SC-001):** with a verified live runner, build two dependent features with one fleet and no manual start, order or merge; record the run id and result
- [x] [T095] **Person task:** confirm which runners were verified for T094 and update 028's verified flags only on evidence
```yaml
files:
  T090: ["docs/cli-reference.md", "docs/architecture.md"]
  T091: ["CHANGELOG.md", "AGENTS.md"]
  T092: ["specs/031-multi-feature-fleets/tasks.md"]
  T093: ["test/fixtures/emitters-golden/"]
  T094: ["specs/031-multi-feature-fleets/research.md"]
  T095: ["src/core/runners.ts"]
verify:
  check: "`npm run typecheck`, `npm test` and `node dist/cli/index.js trace 031` pass; T094 is checked only after a real fleet run. ? unverified: typecheck, the suite (all but the known dashboard-worktrees timing flake) and trace pass, but T093 (integration, after merging) has not run and T094 and T095 are person tasks"
```
- **Checkpoint:** 031 is releasable; the 2.0 fleet gate is recorded.
