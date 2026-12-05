---
feature: 039-parallel-reads-sibling-output
status: draft
created: 2026-12-03
---

# Implementation Plan — analyze flags a parallel task that reads another parallel task's output

> The HOW. Reference spec by ID — do not restate it. No `ui.md`: the feature is CLI output only.

## Technical context

- **Stack:** TypeScript (ESM, NodeNext), Node ≥ 22, Vitest. No new dependency.
- **Key code:** `src/core/lanes.ts` (path normalization `normalizePath`/`overlaps`, `laneConflicts`, `nextStageTasks`),
  `src/core/analyze.ts` (`analyzeProject`, `AnalysisReport.lanes`), `src/cli/analyze.ts` (text output, exit status),
  `TaskLine` from the per-file format dispatcher (`src/core/spec-format/dispatch.ts`), which already gives the same
  `TaskLine[]` for 1.x and v2 task lists.
- **Constraints:**
  - A pure function in `src/core`; `analyze` stays a local machine read at zero model tokens (Principle 3; AGENTS.md
    "small, pure functions in src/core").
  - Every FR maps to a test whose title starts with `039:FR-###:` in a plain `it` (Principle 5).
  - Output without a finding is byte-identical to today (Principle 7, least surprise): the new JSON key appears only
    when there is a finding.

## Architecture

```
TaskLine[] (dispatcher, 1.x or v2)
   │
   ├─ parallelRuns(tasks)        open tasks of a phase, split into runs of consecutive [P] tasks
   │                             (the same grouping nextStageTasks uses for a parallel stage)
   │
   └─ siblingReads(feature, tasks) ── for each run: readsAmong(run)
                                        reader = a task in the run
                                        named  = paths found in reader.description, normalized
                                        owner  = another task in the run with a path p where
                                                 named == p or named is under folder p
                                        → SiblingRead { feature, phase, reader, owner, paths[] }

analyzeProject ── report.lanes.reads (only when non-empty)
CLI analyze    ── one warning line per finding; exit status unchanged (FR-004)
040            ── readsAmong(candidateStage) to hold back readers (FR-008)
```

- **New module `src/core/sibling-reads.ts`** (keeps `lanes.ts` from growing):
  - `namedPaths(description)`: tokens that look like repo paths (contain `/` or end in a file extension; backticks and a
    leading `./` stripped), normalized with the same `normalizePath` as declared paths, so `docs/X.md`, `` `docs/x.md` ``
    and `./docs/x.md` match (spec edge cases).
  - `readsAmong(tasks)`: the pairs within one set of tasks that run together. Exported for 040 (FR-008).
  - `siblingReads(feature, tasks)`: splits each phase's open tasks into parallel runs and calls `readsAmong` per run.
- **analyze:** `analyzeProject` adds `siblingReads(f.dir, f.tasks)` next to `laneConflicts`; the report gains
  `lanes.reads?: SiblingRead[]`. The CLI prints each as a warning and does not count it in the exit status.
- **Message** (FR-003): `<feature> phase <n>: T013 names \`docs/x.md\`, which T012 writes; both are [P] in the same
  stage — order T013 after T012 (drop its [P], or move it after a non-parallel task or to a later phase)`.

## Phased approach

- **Phase 0 — Research:** none needed. The grouping rule and path normalization already exist in `lanes.ts`; the 038
  pre-fix task list, with T013 naming `docs/cli-reference.md`, is the SC-001 fixture (SC-001 revised 2026-12-04).
- **Phase 1 — Foundation:** `src/core/sibling-reads.ts` with `namedPaths`, `readsAmong`, `siblingReads` and their unit
  tests (FR-001, FR-002, FR-007, FR-008, the edge cases).
- **Phase 2 — US-1:** wire into `analyzeProject` and the CLI (warning line, `--json`), the SC-001 fixture test, 1.x and
  v2 parity test (FR-003..FR-006), docs (FR-009).
- **Phase 3 — US-2:** the no-finding cases end to end through `analyze` (FR-007), and a run over this repository's own
  specs (SC-002).

## Requirement mapping

| Requirement | How it's satisfied |
|---|---|
| FR-001 | `siblingReads` over open tasks; runs = consecutive open `[P]` tasks of a phase, as `nextStageTasks` groups a parallel stage |
| FR-002 | owner match: named path equals a declared path, or starts with `<declared folder>/` (normalized) |
| FR-003 | the warning line names reader, owner, path(s) and the fix |
| FR-004 | warning only: `src/cli/analyze.ts` exit-status expression does not read `lanes.reads` |
| FR-005 | input is the dispatcher's `TaskLine[]`; a test runs the same list in 1.x and v2 form |
| FR-006 | `lanes.reads` entries `{feature, phase, reader, owner, paths}`, beside `conflicts` and `declarations` (see Risks) |
| FR-007 | non-`[P]` reader, other phase, different run, own path, checked task: all excluded by construction; one test each |
| FR-008 | `readsAmong` exported from `src/core/sibling-reads.ts`; `lane` (040) imports it from there, as it does `lanes.ts` |
| FR-009 | `docs/cli-reference.md` (`ambykit analyze`), `docs/artifacts/tasks.md` (the `[P]` rule), changelog line |
| US-1 | Phase 2 |
| US-2 | Phase 3 |
| SC-001 | fixture test: a 038-shaped list, T013 naming `docs/cli-reference.md`, gives exactly one finding (T013 → T012) |
| SC-002 | `node dist/cli/index.js analyze --json` on the repo: every `lanes.reads` entry checked by a person (Verify of Phase 3) |
| SC-003 | timed by hand before and after (`analyze` on the repo, best of 5), recorded in the Phase 3 Verify result |

## Risks & decisions

- **FR-006 reading.** "The existing issue shape" is read as: the same shape as the existing lane findings
  (`lanes.conflicts`), in a new `lanes.reads` array that appears only when non-empty. Putting it in `issues[]` would make
  `analyze` exit 1, which FR-004 forbids. If the owner meant no new key at all, that needs a `clarify`.
- **False positives from prose.** A description that mentions a sibling's file only in passing is reported; the spec
  accepts this (Assumptions). Tokens without `/` and without an extension (e.g. `analyze`) are never paths, which keeps
  ordinary words out.
- **Continuation lines.** `TaskLine.description` holds the task line only; that matches the spec's assumption.
