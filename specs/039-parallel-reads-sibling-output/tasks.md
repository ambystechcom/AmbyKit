---
format: 2
feature: 039-parallel-reads-sibling-output
created: 2026-12-03
---

# Tasks — analyze flags a parallel task that reads another parallel task's output

> Line format: `- [ ] [T###] [P?] [US#] description`
> `[x]` = done (source of truth for `ambykit dashboard`). `[P]` = parallelizable. `[US#]` = story tag.
> Each phase ends with one `yaml` block: `files:` maps each `T###` to its repo-relative paths (dirs end `/`, no globs; `[P]` tasks in a phase must not share or nest paths) and `verify:` holds the phase's `check:`. Change them with `ambykit edit files|verify`, never by hand.
> Gate: no user-story task starts until Foundational completes.
> Markers go last on the task line: `⚠ BLOCKED: <reason>` for a task that cannot proceed, `↪ DEVIATION: <note>` for a change from the plan. The glyph is optional (`BLOCKED:` works too); remove `⚠ BLOCKED:` when resolved.
> Run the phase's `check:` before the checkpoint, then record it: `ambykit edit verify <feature> <phase> --result=passed|failed|unverified [--why=<why>]` (shown as `✓ passed`, `✗ failed: <why>` or `? unverified`); a later run overwrites it.

## Phase 1 — Foundational  (blocks all feature work)

- [x] [T001] Sibling-read detection module: `namedPaths` (path tokens in a description, normalized like declared paths), `readsAmong` (reader → owner pairs within tasks that run together; exported for 040), `siblingReads` (per phase, per run of consecutive open `[P]` tasks) and the `SiblingRead` type — plan "Architecture"
- [x] [T002] Unit tests for the detection: exact path, path under an owned folder, backticks and `./`, several paths in one pair, two tasks naming each other, a path no task owns, the own-path, non-`[P]`, other-phase, serial-in-between and checked-off exclusions — 039:FR-001, FR-002, FR-007, FR-008
```yaml
files:
  T001: ["src/core/sibling-reads.ts"]
  T002: ["test/core/sibling-reads.test.ts"]
verify:
  check: "npm run typecheck && npx vitest run test/core/sibling-reads.test.ts"
```

## Phase 2 — User story US-1  (priority: P1)

- [x] [T010] [US1] `analyzeProject` collects the findings per feature into `lanes.reads`, present only when non-empty — 039:FR-001, FR-006
- [x] [T011] [US1] `ambykit analyze` prints one warning line per finding (reader, owner, paths, the fix) and leaves the exit status unchanged — 039:FR-003, FR-004
- [x] [T012] [P] [US1] CLI tests: 038's pre-fix task list gives exactly one finding (T013 → T012), a folder owner, 1.x and v2 lists give the same finding, `--json` carries `lanes.reads`, exit status 0 — 039:FR-001..FR-006, SC-001 ↪ DEVIATION: the 038-pre-fix fixture's T013 names `docs/cli-reference.md` (SC-001 revised 2026-12-04)
- [x] [T013] [P] [US1] Docs: the `ambykit analyze` section of the CLI reference (the warning, `lanes.reads` in `--json`), the `[P]` rule on the tasks artifact page, and a changelog line under Unreleased — 039:FR-009
- [x] [T014] [US1] Docs test: the CLI reference names the sibling-read warning and `lanes.reads`, and the tasks page states the `[P]` rule — 039:FR-009
- **Checkpoint:** US-1 is demoable: `ambykit analyze` warns on 038's pre-fix task list.
```yaml
files:
  T010: ["src/core/analyze.ts"]
  T011: ["src/cli/analyze.ts"]
  T012: ["test/cli/analyze-sibling-reads.test.ts", "test/fixtures/sibling-reads/"]
  T013: ["docs/cli-reference.md", "docs/artifacts/tasks.md", "CHANGELOG.md"]
  T014: ["test/docs-sibling-reads.test.ts"]
verify:
  check: "npm run typecheck && npx vitest run test/core/sibling-reads.test.ts test/cli/analyze-sibling-reads.test.ts test/docs-sibling-reads.test.ts && node scripts/check-docs-sync.mjs"
  result: passed
```

## Phase 3 — User story US-2  (priority: P2)

- [x] [T020] [P] [US2] CLI tests for the quiet cases through `ambykit analyze`: non-`[P]` reader, other phase, a serial task in between, own path, a checked-off owner or reader — no warning, output unchanged — 039:FR-007
- [x] [T021] [P] [US2] Repo test: `siblingReads` over every `specs/*/tasks.md` of this repository returns only pairs listed in the test as confirmed by a person (none expected today) — 039:SC-002
- **Checkpoint:** US-2 is demoable: `ambykit analyze` on this repository prints no sibling-read warning.
```yaml
files:
  T020: ["test/cli/analyze-sibling-reads-quiet.test.ts"]
  T021: ["test/core/sibling-reads-repo.test.ts"]
verify:
  check: "npx vitest run test/cli/analyze-sibling-reads-quiet.test.ts test/core/sibling-reads-repo.test.ts"
  result: passed
```

## Phase 4 — Polish

> SC-003 is measured by a person after the run (owner decision 2026-12-04: a lane has no build without the check
> and no timing wrapper): `analyze` on this repo with main's build (before) and 039's build (after), best of 5,
> recorded in the dogfood record. It is a note, not a task, so the run does not plan a lane for it.

- [x] [T030] Full gate: `npm run typecheck`, `npm test`, `node scripts/check-docs-sync.mjs`, `ambykit analyze` (no new error), `ambykit trace 039` covers FR-001 to FR-009
```yaml
files:
  T030: ["specs/039-parallel-reads-sibling-output/tasks.md"]
verify:
  check: "every command in T030 passes; `ambykit trace 039` reports full coverage"
  result: passed
```
