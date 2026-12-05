# codex on windows — not verified

> 033 T064. Observed by the assistant on the owner's machine on 2026-12-04 and 2026-12-05. The owner signed off on
> 2026-12-04 (#74); on 2026-12-05 the 030 T091 trial found that the sandbox blocks child processes (below), and the owner
> reverted it: `src/core/runners.ts` has `verified: false` for codex. The command and the result reading below stay.

## Why it is not verified

The only Windows sandbox that runs headless, `unelevated` (a restricted token), does not let a process inside it start
another: `spawnSync` and `execSync` in Node both fail with `EPERM` (`codex sandbox -c sandbox_mode="workspace-write" -c
windows.sandbox="unelevated" -- node -e …`). Codex starts each shell command itself, so `ambykit activity` works, but a
check that spawns further processes fails: `npm test`, `npx vitest` and `node --test` (`spawn EPERM`). A Codex lane can
write code but cannot run the tests, and QA fails every phase whose Verify line runs them (030 T091: three rounds on
`node --test test/`, then escalated). The `elevated` sandbox may allow it, but it waited headless with no event. Codex
becomes runnable again when a sandbox mode that runs headless and allows child processes is recorded here.

- **Runner:** codex
- **OS:** windows (Windows 11 Pro 10.0.26340, Node 24.22.3)
- **Assistant version:** 0.174.0 (codex-cli), the native `codex.exe` in `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin` (no `.cmd` shim)
- **Invocation:** `codex exec --sandbox workspace-write -c approval_policy="never" -c windows.sandbox="unelevated" --json -`, run in the lane directory; a QA or architect job adds `--add-dir <run directory>` for its verdict file
- **Prompt delivery:** stdin (`-`), the lane prompt from `lanePromptText`, about 1,300 characters
- **Exit behaviour:** a finished turn exits 0 and ends with a `turn.completed` event; a failed turn (unknown model) exits 1 with an `error` and a `turn.failed` event. Exit 0 alone is not proof of work: plain `codex exec -` exited 0 after every write and `ambykit` call was refused by the read-only default sandbox.
- **Usage reported:** yes, in each `turn.completed` event (`input_tokens`, which includes `cached_input_tokens`, and `output_tokens`); `ambykit run` counts input without the cached part, plus output, as it does for Claude. No cost is reported.
- **Checked by:** Claude (assistant) for Gustavo Barrientos, 2026-12-04; signed off by the owner (Gustavo Barrientos), 2026-12-04, range `>=0.174.0 <1.0.0`, accepting that the sandbox, not `fleet.allowedCommands`, bounds a Codex lane

## The sandbox, not an allow list

Codex has no per-command allow list like Claude's `--allowedTools`. A Codex lane may run any command, inside the
`workspace-write` sandbox: it writes in the lane directory, each `--add-dir`, and the temp folders, and nowhere else.
`fleet.allowedCommands` is still named in the worker prompt, but for Codex the sandbox is what is enforced. The owner
accepted this when signing off.

On Windows this install saves `[windows] sandbox = "elevated"`. With it, `workspace-write` waited headless with no event
for more than ten minutes, most likely for an elevation step nobody can approve. The runner therefore passes
`-c windows.sandbox="unelevated"` (a restricted token), which ran normally and still denied writes outside the lane. The key
is read only on Windows, so the command is the same everywhere. Neither override changes the user's `config.toml`.

## What was run

Scratch project (not this repository): feature `001-hello`, two `[P]` tasks, `ambykit worktree` and `ambykit lane` gave two
lanes. `ambykit` is not on this machine's PATH (it runs from the repository as `node dist/cli/index.js`), so a small
`ambykit` wrapper was put on PATH for the Codex processes, as an installed AmbyKit would be.

| # | Command | Result |
|---|---|---|
| 1 | the 1.6 registry's `codex exec -` | exit 0 in 34 s, nothing done: the default sandbox is read-only and every write and `ambykit` call was refused ("approval request failed") |
| 2 | `--sandbox workspace-write --json` with the saved `elevated` Windows sandbox | one message, then no event for over ten minutes; stopped by hand, nothing written |
| 3 | plus `-c approval_policy="never" -c windows.sandbox="unelevated"` | exit 0 in 26 s, usage in `turn.completed`; the `ambykit` calls failed only because the test wrapper had a broken path (fixed) |
| 4 | the same command with a working `ambykit` | exit 0 in 83 s: `src/hello.js` written, T001 ticked, `activity` reported `working` and `done`, the directive read (`continue`) |
| 5 | `--model no-such-model-xyz` | exit 1 in 3 s, `error` and `turn.failed` events, no usage |
| 6–8 | asked to write outside the lane | Codex declined each time without running the command (the model, not yet the sandbox) |
| 9 | `codex sandbox -c sandbox_mode="workspace-write" -c windows.sandbox="unelevated" -- pwsh …` | a write in the lane succeeded; a write to `E:\src\ambystech\oss\` was denied ("Access to the path … is denied"); temp folders are writable by design |
| 11 | 030 T091: `ambykit run 002-add --assistant=codex --unattended` on a v2 feature whose Verify line is `node --test test/` | the worker built and ticked both tasks (its only change to `tasks.md`); QA failed three rounds with `spawn EPERM` from the check and the run escalated |
| 12 | `codex sandbox … -- node -e "spawnSync(process.execPath, ['-v'])"` and `… -- node --test test/` | `EPERM` from `spawnSync`, `execSync` and `node --test` |
| 10 | a full `ambykit run 001-hello --assistant=codex --unattended --yes` session on this branch's runner | lane-1-2 (T002): worker, QA pass, architect pass, committed and merged into the feature branch; the reviewers wrote their verdicts in the run directory through `--add-dir`; usage read for every process. lane-1-1 (T001): QA asked three times for a test of FR-001, which T001 (owning only `src/hello.js`) could not add, so the run escalated it after the round limit, as designed. That is a flaw in the scratch task list, not in the runner. |
