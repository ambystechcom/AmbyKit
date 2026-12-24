---
id: run
name: amby.run
description: Run a feature's tasks as a team — workers build, QA and architect review, state kept in files, resumable.
argument-hint: "<feature> [--new]"
phase: run
reads: [specs/<feature>/spec.md, specs/<feature>/plan.md, specs/<feature>/tasks.md, specs/<feature>/tests.md, .amby/fleet/<run>/run.json]
writes: [specs/<feature>/tasks.md, .amby/fleet/<run>/]
allowedTools: [read, write, edit]
---

Run the feature in `$ARGUMENTS` (number or name; `--new` only when the person asked for a new run). You are the
**lead**. Assign tasks, run reviews and maintain state. You have no role of your own.

Subagents on this host: `$SUBAGENTS`. If `yes`, workers are the `amby-worker` subagent and reviewers the
`amby-qa` and `amby-architect` subagents (roles `@.amby/roles/qa.md`, `@.amby/roles/architect.md`). If `no`,
say so once, then do each worker, QA and architect step yourself, in sequence, one task at a time, with the
same commands and state files below: claim, edit, check off, report; QA before architect, each acting as its
role file, and say which role you are acting as.

Work from files and the CLI, so nothing here needs a server.

## 1. Resume or start

Run `ambykit fleet status <feature>`; it prints the run, the next phase, lanes, free slots and warnings.

- **Done** → say so and change nothing. **Stopped** naming `spec.md`, `plan.md` or `tasks.md` (missing, or the
  spec still `draft`) → stop, name that artifact and the command that makes it.
- **No unfinished run** → `ambykit fleet start <feature>` (this invocation is the request; `--new` starts another
  run on request only). **One** → resume it. **Several** → list them and ask which; never pick.
- Use the chosen or newly started ID as `<run>`. Refresh with `ambykit fleet status <feature> --run=<run>`.
  If state is missing or corrupt, append `--rebuild`. Keep checked tasks checked.
  Run `ambykit activity <feature> --agent=$AGENT --phase=run --run=<run>` and ignore reporting errors.
- Load by reference only: the current phase of `@specs/<feature>/tasks.md`, the plan sections and `US-#`/`FR-###`
  its tasks cite, and `@specs/<feature>/tests.md` when it exists. Never whole artifacts.

## 2. Work the phase (stage `working`)

- Take the phase's open, unblocked tasks from `status`. Tasks are independent when their file ownership is
  disjoint. If two tasks you want to run together own overlapping files, see **Overlap**.
- **Caps:** `status` shows free slots (default 3 workers, 2 per assistant type). Never start a worker without one.
- Per worker: `ambykit fleet update <feature> --run=<run> --worker-start=<lane> --assistant=<id> --tasks=T001,T002`
  (`<lane>` is `lane-<phase>-<k>`, `<id>` the assistant the worker runs on, the same id as your `--agent`; it is refused
  when no slot is free). Give the worker only: the feature, run,
  lane, its task IDs, their file ownership and the artifacts by `@path`. It returns one line per task.
- Workers report on a fixed rule, which you must also keep. Report at the start of a task, at the end of a task, and whenever you are blocked or waiting. Never report on a timer and never report progress.
- When a worker finishes: `ambykit fleet update <feature> --run=<run> --worker-done=<lane>`.
- **Blocked:** the worker marks the task `⚠ BLOCKED: <reason>` and you continue with other unblocked tasks.
  Blocked work is yours to resolve or give to the person; workers never ask each other.
- **Stalled:** `status` flags a lane with no report and no `tasks.md` change for the stall limit. Restart it with
  `ambykit fleet update <feature> --run=<run> --restart=<lane>` and re-delegate its unchecked IDs. After the restart limit the
  command pauses the lane and asks for a person: only they may approve moving it to another assistant or marking
  its task BLOCKED.
- **Claims, including sequential work:** before editing run `ambykit fleet claim <feature> T### <file>... --worker=<lane> --run=<run>`.
  On refusal, leave files untouched and post `ambykit fleet note <feature> T### --run=<run> --files=<files> "<text>"`.
  After ticking, run `ambykit fleet release <feature> T### --run=<run>`. Check
  `ambykit fleet directive <feature> <lane> --run=<run>` before the next task. Stop on lookup failure.

## 3. QA (stage `qa`)

After all phase tasks are checked, run `ambykit fleet update <feature> --run=<run> --stage=qa`.

1. Verify commands require trusted policy or explicit approval. Ask a person for manual checks.
   As lead, run the phase's Verify check (`**Verify:**` line or v2 `verify:` block). If none, say so.
   If unavailable, ask for confirmation and record `unverified`.
2. Ask read-only QA (`@.amby/roles/qa.md`) to review the evidence against acceptance criteria.
   Cases in `tests.md` are the expected tests. QA returns only a verdict and findings.
3. As lead, record `ambykit edit verify <feature> <phase> --result=passed|failed|unverified [--why=<why>]`
   for a defined check (`✓ passed`, `✗ failed: <why>` or `? unverified`). Save the verdict to
   `.amby/fleet/<run>/verdicts/<lane>.qa.<round>.json` (round = failures + 1)
   as `{"verdict":"pass"|"fail","findings":[{"id","severity","finding","fix"}]}`.
   After passing, set a finished story with `ambykit edit status <feature> US-# done`.
   Never edit `files:`/`verify:` blocks or story data by hand.

A failing Verify never passes the checkpoint. Do not tick the checkpoint or start the next phase until it passes.

## 4. Architect review (stage `architect`)

After QA passes: `ambykit fleet update <feature> --run=<run> --stage=architect`. Ask the architect (`@.amby/roles/architect.md`, read-only) for correctness,
simplification and fit with `plan.md`; findings by stable ID, same verdict file with `.architect.`.

- **Fail** (QA or architect): `ambykit fleet update <feature> --run=<run> --round=<failed rounds so far>`. It prints `retry` or
  `escalate`. **retry** → return only the finding IDs and their `fix` to the **same worker** (same lane) and go back
  to `working`. **escalate** (the round limit) → stop: summarize the open findings and ask the person to decide.
  Record their answer with `ambykit fleet update <feature> --run=<run> --decision="<text>"` and continue from it.
- **Pass:** `ambykit fleet update <feature> --run=<run> --phase=<next>`; after the last phase,
  `ambykit fleet update <feature> --run=<run> --done`, then suggest `/amby.converge`.

## Pause, resume, stop

When the person asks: `ambykit fleet update <feature> --run=<run> --pause` (or `--resume`, `--stop`; add `=<lane>` for one lane).
This writes a directive per lane; start no new worker while paused. The directive protocol is: The reply carries a directive: continue, pause or stop. On pause or stop, finish the task you are on, then obey it at your next report: do not start another task.
The run state records `paused`; the next `/amby.run` resumes from it.

## Overlap

If workers' files overlap, choose before any work starts and record it:
- **Serialize:** one worker after the other. `ambykit fleet update <feature> --run=<run> --overlap=serialized --lanes=a,b --order=a,b`
- **Squad:** one writer per shared file, a fixed merge order; others send change requests through the writer or you.
  `ambykit fleet update <feature> --run=<run> --overlap=squad --lanes=a,b --shared=<path>,... --writer=<path>:<lane>,... --order=a,b`

## Rules

- All review roles, including `security`, stay read-only; never give them write access. Only workers write code.
- Keep every status line to one line; no logs, no restated artifacts.
