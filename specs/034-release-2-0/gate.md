---
feature: 034-release-2-0
created: 2026-11-24
---

# Release gate — 2.0.0

> The five conditions of US-2, each with a result (`met` | `not met` | `pending`), the date it was checked and the evidence (a command
> and its summarised output, a run URL or a recorded file). `npm run release:check` (`scripts/release-gate.mjs`) reads this table and
> stops a 2.0.x release at the first row that is not `met` with a date and evidence. A `pending` row names the task that fills it.
> Preconditions that are not gate conditions (D-2): the Antigravity plugin is published and install-tested (036 T034, T035, T037),
> and `rc-report.md` records a project other than this repository (FR-009). The script checks those too.

| ID | Condition | Result | Date | Evidence |
|---|---|---|---|---|
| C1 | AmbyKit's own specs are migrated to format v2 | met | 2026-12-05 | 030 T095: `migrate` converted 78 files with 0 skipped (039 and 040 were already v2); a second run and `migrate --dry-run` report 0 to convert; on the migrated tree `analyze` exits 0 with no error, `trace` passes for all 41 features and the full suite passes (2,874 tests). Recorded in `specs/030-spec-v2-and-migrate/notes.md` |
| C2 | 1.x files are still read | met | 2026-12-05 | `npx vitest run test/release/legacy-fixtures.test.ts` passes; the frozen 1.x copy of this repo's specs (`test/fixtures/own-specs-1x/`) still reads to the committed 1.x model and the 020/030 output baselines, and migrates with the same model (`test/core/spec-model-baseline.test.ts`, `test/parity-030.test.ts`, `test/cli/unchanged-output-030.test.ts`); full suite passing on the migrated tree |
| C3 | Two dependent features were built by one fleet | met | 2026-12-04 | fleet-2 built 039 then 040 (040 depends on 039) with no task work by a person: 039 10/10 and 040 12/12 tasks, typecheck clean, full suite passing, `trace 039` 9/9 and `trace 040` 8/8 (`specs/033-stable-run-and-plugin-api/dogfood.md`, Result passed; 031 T094 ticked; merged in #72) |
| C4 | The dashboard redesign was designed with the design phase and built with AmbyKit | met | 2026-12-05 | `specs/032-dashboard-redesign-and-metrics/ui.md` signed off 2026-11-19 (T050); built from 032's spec, plan and tasks; keys-only tour by the owner passed (032 T113, recorded in 032 `research.md`) |
| C5 | CI is green on Node 22 on Linux, macOS and Windows | met | 2026-12-05 | candidate `release/2.0.0-rc.1` (#79): build on ubuntu-latest, macos-latest and windows-latest (Node 22) and specs all passed, https://github.com/ambystechcom/AmbyKit/actions/runs/47484415625; T042 re-checks it on `release/2.0.0` before the final tag |

## Published (T085, T086)

- **C5 re-checked (T042):** `release/2.0.0` (#84): build on ubuntu-latest, macos-latest and windows-latest (Node 22) and specs all passed,
  https://github.com/ambystechcom/AmbyKit/actions/runs/47490911634.
- **Published (T085), 2026-12-05:** GitHub Release `v2.0.0` on `main` at ee0e435 (https://github.com/ambystechcom/AmbyKit/releases/tag/v2.0.0);
  `publish.yml` run https://github.com/ambystechcom/AmbyKit/actions/runs/47491721536 checked the tag, passed the gate
  (`C1 to C5 met, Antigravity plugin published, candidate report recorded`) and published `@ambystech/ambykit@2.0.0` under `latest`
  with provenance through trusted publishing (https://search.sigstore.dev/?logIndex=4267336928).
- **Fresh install (T086, SC-004):** in an empty directory, `npx -y @ambystech/ambykit@2.0.0 --version` prints `2.0.0` and
  `npx -y @ambystech/ambykit@2.0.0 migrate --help` prints its usage. `npm view @ambystech/ambykit dist-tags` →
  `{ latest: '2.0.0', next: '2.0.0-rc.1' }`.
