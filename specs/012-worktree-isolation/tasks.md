---
format: 2
feature: 012-worktree-isolation
created: 2026-08-25
---

# Tasks — Worktree isolation — work on features in parallel

> Line format: `- [ ] [T###] [P?] [US#] description (file/path)`
> `[x]` = done (source of truth for `ambykit dashboard`). `[P]` = parallelizable. `[US#]` = story tag.
> Gate: no user-story task starts until Foundational completes.

## Phase 1 — Setup

- [x] [T001] Create branch `012-worktree-isolation` from `main` (git)

## Phase 2 — Foundational  (blocks all feature work)

- [x] [T010] [P] Git wrappers via `execFileSync`: `isRepo`, `defaultBranch`, `branchExists`, `currentBranch`, `worktreeList` (porcelain parse), `isDirty`, `isMerged`
- [x] [T011] [P] Pure worktree logic: `featureIds`, `worktreePath`, `ensureGitignore(text)`, `planCreate`/`planRemove`, `staleWorktrees`
- [x] [T012] [P] Add `worktrees?: boolean` to `AmbyConfig` and the zod schema, default absent/false
- [x] [T013] [P] Test helper: temp git repo with initial commit on `main`, `.amby/`, `specs/003-foo/`; skip when git missing
- [x] [T014] Unit tests for `worktree.ts` pure functions and `git.ts` porcelain parsing
- [x] [T015] Export new core modules; `npm run typecheck && npm test` green

```yaml
files:
  T010: ["src/core/git.ts"]
  T011: ["src/core/worktree.ts"]
  T012: ["src/core/types.ts", "src/core/config.ts"]
  T013: ["test/helpers/git-repo.ts"]
  T014: ["test/core/worktree.test.ts"]
  T015: ["src/core/index.ts"]
```

## Phase 3 — User story US-1  (priority: P1)

- [x] [T020] [US1] `WorktreeCommand` skeleton: name/summary/usage, subcommand dispatch, not-a-repo guard (FR-009), register in `COMMANDS`
- [x] [T021] [US1] Create path: validate feature (FR-004) → existing worktree no-op (FR-005) → ensure `.gitignore` (FR-002) → `git worktree add` with/without `-b` from default branch (FR-003)
- [x] [T022] [US1] `--dry-run` and `--json` output for create (FR-008)
- [x] [T023] [US1] Edge cases: branch checked out elsewhere, directory present but unregistered → refuse with path
- [x] [T024] [US1] E2E tests for FR-002/003/004/005/008/009 and SC-002 (main checkout `git status` unchanged)
- **Checkpoint:** US-1 is demoable — `ambykit worktree 003-foo` yields `.worktrees/003-foo` on branch `003-foo`.

```yaml
files:
  T020: ["src/cli/worktree.ts", "src/cli/index.ts"]
  T021: ["src/cli/worktree.ts"]
  T022: ["src/cli/worktree.ts"]
  T023: ["src/cli/worktree.ts"]
  T024: ["test/cli/worktree.test.ts"]
```

## Phase 4 — User story US-2  (priority: P1, depends-on US-1)

- [x] [T030] [US2] `list`: table of feature, branch, path, clean/dirty, stale; `--json` array (FR-006)
- [x] [T031] [US2] `remove <id> [--force]`: nonexistent → info exit 0; dirty guard; `git worktree remove`; branch untouched (FR-007)
- [x] [T032] [US2] E2E tests for FR-006/007 and SC-003
- **Checkpoint:** US-2 is demoable — create two, list both, remove one.

```yaml
files:
  T030: ["src/cli/worktree.ts"]
  T031: ["src/cli/worktree.ts"]
  T032: ["test/cli/worktree.test.ts"]
```

## Phase 5 — User story US-3  (priority: P2, depends-on US-1)

- [x] [T040] [US3] Append the "Current feature" resolution paragraph to `buildAmbyRegion` (FR-010)
- [x] [T041] [P] [US3] Test: `findProjectRoot` from inside `.worktrees/<id>/sub` returns the worktree root, not the parent
- [x] [T042] [US3] Update rules snapshot tests if any assert the region text; `ambykit sync`; `ambykit check` clean
- **Checkpoint:** US-3 is demoable — rules region states the resolution order.

```yaml
files:
  T040: ["src/core/rules.ts"]
  T041: ["test/core/worktree.test.ts"]
  T042: ["test/", "AGENTS.md", ".claude/"]
```

## Phase 6 — User story US-4  (priority: P2, depends-on US-1)

- [x] [T050] [P] [US4] Add `confirm(question, defaultNo)` y/N prompt with the same TTY guards as `multiSelect`
- [x] [T051] [US4] `init`: on TTY && !`--yes`, ask "Enable worktree isolation?" and persist `worktrees` (FR-011a)
- [x] [T052] [P] [US4] Test: init on non-TTY / `--yes` leaves `worktrees` unset without prompting
- [x] [T053] [US4] Specify prompt: final conditional step running `ambykit worktree <id>` when config enables it and repo is git; add `bash` to `allowedTools`, `.amby/config.json` to `reads` (FR-011, FR-009)
- [x] [T054] [US4] Update `specify.mdx` frontmatter `reads` to match; `ambykit sync`; `node scripts/check-docs-sync.mjs`
- **Checkpoint:** US-4 is demoable — opted-in project gets a worktree from `/amby.specify`.

```yaml
files:
  T050: ["src/cli/ui/interactive/prompt.ts"]
  T051: ["src/cli/init.ts"]
  T052: ["test/cli/interactive-nontty.test.ts"]
  T053: ["src/prompts/specify.md"]
  T054: ["site/src/content/docs/workflow/specify.mdx"]
```

## Phase 7 — User story US-5  (priority: P3, depends-on US-2)

- [x] [T060] [US5] `check`: warn per worktree whose branch is merged into the default branch, with the remove command (FR-013)
- [x] [T061] [P] [US5] Test for the stale-worktree warning
- [x] [T062] [P] [US5] Document `ambykit worktree` in both CLI references
- [x] [T063] [P] [US5] README CLI table row + "Parallel features" section in the workflow guide
- [x] [T064] [P] [US5] Add `worktree` to the `src/cli/` structure line so docs-sync A9 passes
- [x] [T065] [US5] `node scripts/check-docs-sync.mjs` and site build pass
- **Checkpoint:** US-5 is demoable — `check` flags stale worktrees; docs describe the workflow.

```yaml
files:
  T060: ["src/cli/check.ts"]
  T061: ["test/cli/worktree.test.ts"]
  T062: ["docs/cli-reference.md", "site/src/content/docs/cli/index.mdx"]
  T063: ["README.md", "docs/workflow.md"]
  T064: ["AGENTS.md"]
  T065: ["scripts/check-docs-sync.mjs"]
```

## Phase 8 — Polish

- [x] [T090] Final `npm run typecheck && npm test`; open PR `012-worktree-isolation` → `main` (git)
- [x] [T091] Follow-up (SC-005, non-blocking): develop the next feature inside `.worktrees/` and note it in that feature's spec (specs/) — done: 013 built in `.worktrees/013-multi-agent-roles/`
