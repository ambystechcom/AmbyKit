# 034 notes — release steps as they happened

## 2.0.0-rc.1 published (T051), 2026-12-05

- At the owner's request, the assistant created the GitHub Release `v2.0.0-rc.1`, marked as a prerelease, on `main` at 8e61668 (#78 and #79 merged):
  https://github.com/ambystechcom/AmbyKit/releases/tag/v2.0.0-rc.1
- `publish.yml` run https://github.com/ambystechcom/AmbyKit/actions/runs/47485085059: the tag matched `package.json`, then typecheck,
  tests and build ran; it published with `npm publish --access public --tag next` and a signed provenance statement
  (https://search.sigstore.dev/?logIndex=4265929183).
- `npm view @ambystech/ambykit dist-tags` → `{ latest: '1.6.0', next: '2.0.0-rc.1' }` (the `next` tag took a few minutes to appear);
  `npm view @ambystech/ambykit version` → 1.6.0, so an install without a tag still gets 1.x.
- A fresh `npm install @ambystech/ambykit@next` in an empty directory: `ambykit --version` prints 2.0.0-rc.1 and
  `ambykit migrate --help` exists.
- Gate C5 is filled from the candidate's CI run (#79). T042 stays open until it is checked again on `release/2.0.0`.

## Release branch `release/2.0.0` (T082, T083, T084), 2026-12-05

- Prepared by the assistant at the owner's request, on top of the candidate report (#82): `npm version 2.0.0 --no-git-tag-version`,
  `[Unreleased]` retitled `[2.0.0] — 2026-12-05` with its `Plugins:` line (the rc.1 note removed). The last-1.x line in
  `docs/release.md` already said 1.6.0. Three tests that found the 2.0 entries by the `[Unreleased]` heading also accept `[2.0.0]`.
- T083 gate: typecheck clean, the full suite passes (2,876 tests), docs check passes, `sync --check` in sync, `analyze` exits 0,
  `trace 034` covers 12/12. FR-005 had no citing test: `test/release/own-specs-v2.test.ts` now checks every own spec is v2 and a
  dry-run migrate has nothing to do. Goldens re-recorded with no content change; `sync` twice, both no-ops.
- T084: `npm run release:check` → `release gate for 2.0.0: C1 to C5 met, Antigravity plugin published, candidate report recorded`.
- C5 is checked again on this branch's CI (T042) before the tag.

## Runbook read-through (T062), 2026-12-05

- Done after the release, by the owner with the assistant, against what was actually run that day: `docs/release.md` (checklist and
  rollback) and `gate-runbook.md`. Every step is a command a person can type. Read-only rehearsal:
  `npm dist-tag ls @ambystech/ambykit` → `latest: 2.0.0`, `next: 2.0.0-rc.1`; `gh release view v2.0.0` → not a prerelease,
  published on ee0e435; `gh release view v2.0.0-rc.1` → prerelease; `npm view @ambystech/ambykit-emitter-antigravity version` → 1.0.1.
- Changes to `docs/release.md` from the run:
  - step 2: the candidate gets a dated line at the top of `[Unreleased]`, because the 2.0 tests read the entries under that heading;
  - step 2: the `next` tag can take a few minutes to show;
  - step 3: the version has a dot (`2.0.0-rc.1`); `@next` avoids the typo;
  - step 6: the `awk` line that saves the `[2.0.0]` block (checked: the same 146 lines used for the release), and `--target`
    with a full commit hash, because a short one is refused.
- Found: this repository's own `.amby/templates/spec.md` and `tasks.md` were still the 1.x templates (gate-runbook step 6, missed at
  T095), so `/amby.specify` and `/amby.tasks` here would have written 1.x files. Replaced with `src/templates/`; `check` and
  `sync --check` pass. The rollback commands were read, not run.

