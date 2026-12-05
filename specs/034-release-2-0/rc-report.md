# Release candidate report — 2.0.0-rc.1

> 034 T024 and T052 (FR-009, SC-001). The candidate tried on a project that is not AmbyKit, as reported by the owner.

- **Project:** a private project of the owner (a real 1.x AmbyKit project, not this repository)
- **Date:** 2026-12-05
- **Candidate:** `@ambystech/ambykit@2.0.0-rc.1`, installed from npm with `npm install @ambystech/ambykit@next`
- **Tried by:** the owner (Gustavo Barrientos); recorded by the assistant from the owner's account

## Steps

1. Installed the candidate. The first attempt asked npm for `2.0.0-rc1` (no dot) and failed with `ETARGET`, which was a typo;
   `@next` (or `@2.0.0-rc.1`) installed it.
2. `ambykit migrate --dry-run`, then `ambykit migrate`: every file converted, **0 skipped**; a second `migrate` changed nothing.
3. `ambykit check` and `ambykit analyze`: both clean.
4. A real feature cycle on rc.1 (the AmbyKit workflow from spec to implementation): it worked with no issues.

## Problems

None in AmbyKit. No data loss in `migrate`, so no second candidate is needed (FR-009).

Note for the guide: the version has a dot (`2.0.0-rc.1`). `docs/release.md` and the GitHub release notes already say to install
`@next`, which avoids typing it.
