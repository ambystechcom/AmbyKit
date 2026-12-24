# Tool compatibility

Exact paths and formats AmbyKit emits for each supported assistant. Verified against official docs
(mid-2026). This is the source of truth for the emitters in `src/emitters/` — keep it in sync when a
tool's format changes.

## Selectable targets → emitters

Several targets share one emitter's output (why `BaseEmitter` + thin subclasses exist):

| Target | Emitter | Command surface |
|---|---|---|
| Claude Code (CLI) | `ClaudeEmitter` | `commands` |
| Claude Code (VS Code extension) | `ClaudeEmitter` | identical to CLI |
| GitHub Copilot (VS Code extension) | `CopilotEmitter` | `commands` |
| GitHub Copilot CLI (`copilot`) | `CopilotCliEmitter` | `skills` (no prompt files) |
| OpenCode | `OpenCodeEmitter` | `commands` |
| Cursor | `CursorEmitter` | `commands` |
| Cursor CLI (`cursor-agent`) | `CursorCliEmitter` | `none` (rules-only) |
| Antigravity (IDE) | official plugin `@ambystech/ambykit-emitter-antigravity` | `skills` (workflows retired 2026-10-19) |
| Antigravity CLI (`agy`) | official plugin `@ambystech/ambykit-emitter-antigravity` | `skills` (reuses Antigravity) |
| Codex CLI (`codex`) | `CodexEmitter` | `skills` |
| Gemini CLI (`gemini`) | `GeminiEmitter` | `commands` (TOML) |
| LLxprt Code (`llxprt`) | `LlxprtEmitter` | `commands` (TOML) |
| Qwen Code (`qwen`) | `QwenEmitter` | `commands` |
| Kilo Code (`kilo`) | `KiloEmitter` | `commands` |
| Augment Code (`auggie`) | `AugmentEmitter` | `commands` |
| Windsurf | `WindsurfEmitter` | `workflows` |
| Kiro (IDE + `kiro-cli`) | `KiroEmitter` | `skills` |
| Pi (`pi`) | `CodexEmitter` (alias) | `skills`, identical to Codex |

## Matrix

| Concern | Claude Code | OpenCode | Copilot (VS Code) | Copilot CLI | Cursor | Cursor CLI | Antigravity | Codex CLI |
|---|---|---|---|---|---|---|---|---|
| Rules file | `CLAUDE.md` (+`@AGENTS.md` bridge) | `AGENTS.md` | `.github/copilot-instructions.md` + `AGENTS.md` | same as Copilot VS Code | `.cursor/rules/*.mdc` + `AGENTS.md` | Cursor config + `AGENTS.md` | `AGENTS.md` (+`GEMINI.md`) + `.agents/rules/*.md` | `AGENTS.md` |
| Commands/prompts | `.claude/commands/amby/*.md` | `.opencode/commands/*.md` | `.github/prompts/*.prompt.md` | **none** → skills | `.cursor/commands/*.md` | none | `.agents/skills/<name>/SKILL.md` (shared with Codex) | `.agents/skills/*/SKILL.md` |
| Command frontmatter | `description`, `argument-hint`, `allowed-tools`, `model` | `description`, `agent`, `model`, `subtask` | `description`, `name`, `agent`, `model`, `tools` | (skills) `name`, `description`, `allowed-tools` | plain body | — | `name`, `description` | `name`, `description` |
| Scoped instructions | `.claude/rules/*.md` (`paths:`) | `instructions[]` in `opencode.json` | `.github/instructions/*.instructions.md` (`applyTo`) | same (`applyTo`, `excludeAgent`) | `.mdc` `globs`/`alwaysApply` | via `.mdc` | `.agents/rules/*.md` | nested `AGENTS.md`/`AGENTS.override.md` per directory (no glob key) |
| Args placeholder | `$ARGUMENTS`, `$N`, `$name` | `$ARGUMENTS`, `$1` | `${input:x}` | — | prompt text | — | none — reworded as prose (as Codex) | none — trailing free text only (AmbyKit reworks `$ARGUMENTS` into prose) |
| Agents | `.claude/agents/*.md` | `.opencode/agents/*.md` | `.github/agents/*.agent.md` | `.github/agents/*.agent.md` | UI modes (no file) | — | none (SDK only) | none (skills only) |
| Agent frontmatter | `name`*, `description`*, `tools`, `model` (body = system prompt) | `description`* (+`mode`, `permission`; filename = id) | `description`*, `name`, `tools` | same as Copilot VS Code | — | — | — | — |
| Subagents for `/amby.run` (019) | **confirmed**: the emitted `amby-*` agents are spawnable in a live Claude Code session (checked 2026-11-16); `amby-worker` is emitted at `.claude/agents/amby-worker.md` with `tools` incl. Write/Edit/Bash and `model` from `fleet.workerModel` | unconfirmed: format documented, `amby-worker` emitted at `.opencode/agents/` (no `model`), not run live | unconfirmed: `amby-worker` emitted at `.github/agents/amby-worker.agent.md`, not run live | unconfirmed (shares the Copilot file) | none (UI modes only) | none | none (SDK only) | none (skills only) |
| MCP file | `.mcp.json` | `opencode.json` — **not written** (two incompatible schemas; see `specs/025-mcp-server/research.md`) | `.vscode/mcp.json` | `~/.copilot/mcp-config.json` (user) | `.cursor/mcp.json` | reads `.cursor/mcp.json` | **not written** for the IDE (the CLI uses `.agents/mcp_config.json`, project) | `.codex/config.toml` (TOML) — **out of scope**, AmbyKit does not write it |
| MCP top-level key | `mcpServers` | `mcp` or `mcp.servers` (by version) | `servers` | `mcpServers` | `mcpServers` | `mcpServers` (shared file) | `mcpServers` | `mcp_servers.<id>` (not written) |
| MCP entry shape | `{type:"stdio",command,args}` | — | `{type:"stdio",command,args}` | `{type:"local",command,args,tools:["*"]}` (`tools` required) | `{type:"stdio",command,args}` | same as Cursor | `{command,args}` | — |
| AGENTS.md native | No (bridge) | Yes | Yes (opt-in) | Yes | Yes | Yes | Yes | Yes |

## Matrix — additional targets (feature 016)

Checked 2026-10-26 against vendor docs or the product's own repository (docs or loader source). Only
documented surfaces are emitted (Principle 4).

| Concern | Gemini CLI | LLxprt Code | Qwen Code | Kilo Code | Augment Code | Windsurf | Kiro | Pi |
|---|---|---|---|---|---|---|---|---|
| Rules file | `GEMINI.md` (pointer region) | `LLXPRT.md` (pointer region) | `AGENTS.md` (see below) | `AGENTS.md` | `AGENTS.md` (+`.augment/rules/`) | `AGENTS.md` (+`.windsurf/rules/`) | `AGENTS.md` (+`.kiro/steering/`) | `AGENTS.md` |
| Commands/prompts | `.gemini/commands/*.toml` | `.llxprt/commands/*.toml` | `.qwen/commands/*.md` | `.kilo/commands/*.md` | `.augment/commands/*.md` | `.windsurf/workflows/*.md` | `.kiro/skills/<name>/SKILL.md` | `.agents/skills/<name>/SKILL.md` (as Codex) |
| Command format | TOML: `prompt` (required), `description` | TOML: `prompt` (required), `description` | Markdown + YAML: `description`, `argument-hint` | Markdown + YAML: `description` | Markdown + YAML: `description`, `argument-hint` | Markdown, no frontmatter; 12,000-character limit | `name` (must equal the dir; lowercase, digits, `-`; ≤ 64), `description` | `name`, `description` |
| Args placeholder | `{{args}}` | `{{args}}` | `{{args}}` | `$ARGUMENTS`, `$N` | `$ARGUMENTS` | none — reworded as prose | `$ARGUMENTS` in the CLI only — reworded as prose | n/a for skills — reworded as prose |
| Command name | path under the dir, `/` ⇒ `:`; dots kept | as Gemini | as Gemini; dots kept | filename | filename; subdir ⇒ `:` | filename | directory name | invoked `/skill:<name>` |
| AGENTS.md native | No (opt-in via `context.fileName`) | No (`contextFileName`) | Yes per source; the docs page still says `QWEN.md` only | Yes | Yes | Yes | Yes | Yes (also `CLAUDE.md`) |
| Agents/personas | not emitted | not emitted | not emitted | not emitted | not emitted | not emitted | not emitted | not emitted |
| Subagents for `/amby.run` (019) | none (no documented file format) | none (`/subagent save` only) | none | none | none | none | none | none (shares the Codex output) |
| Sources | github.com/google-gemini/gemini-cli (docs/cli/custom-commands.md, gemini-md.md) | github.com/vybestack/llxprt-code (docs/cli/commands.md, configuration.md) | qwenlm.github.io/qwen-code-docs (features/commands); github.com/QwenLM/qwen-code | kilo.ai/docs (customize/workflows, agents-md) | docs.augmentcode.com/cli (custom-commands, rules) | docs.devin.ai/desktop/cascade (workflows, memories) | kiro.dev/docs (skills, steering) | github.com/earendil-works/pi (packages/coding-agent/docs/skills.md) |

**Gemini and LLxprt (TOML).** The prompt is a TOML literal multi-line string (`'''…'''`), so
backslashes and quotes need no escaping; a body containing `'''` falls back to a basic `"""` string.
The generated notice is a `#` comment. Gemini treats `!{…}` and `@{…}` as shell/file injection, so a
test forbids both in the neutral prompts. AmbyKit adds a `GEMINI.md` / `LLXPRT.md` pointer region and
never edits `.gemini/settings.json`.

**Windsurf.** `.windsurf/workflows/` is read by older Windsurf builds and by Devin Desktop (which
calls it legacy); `.devin/workflows/` works only on the newest builds. The trade-off is recorded
here, and switching is one emitter field.

**Pi** is an alias of the Codex emitter: it reads `.agents/skills/` natively, so the files are
identical and written once. Its activity self-report says `codex`.

**The `.agents/skills/` overlap.** Gemini, Qwen, LLxprt, Kilo, Augment, Windsurf and Pi also read
`.agents/skills/`. With Codex selected they can see each phase twice (once as a command, once as a
skill). This is documented, not suppressed. Augment also reads `.claude/commands/`; the names are
identical and `.augment/` takes precedence, so Claude plus Augment yields no duplicates.

**Subagents (feature 019).** `/amby.run` delegates to a write-capable `amby-worker` and to the read-only
`amby-qa` and `amby-architect` personas. The per-target table is `src/core/subagents.ts`; only a target
confirmed on a live install counts as supported (Principle 4), every other target gets the same prompt with
`$SUBAGENTS` = `no`, so the lead does the worker, QA and review steps itself in sequence from the same state
files. Claude Code is confirmed (the `amby-*` agents from feature 013 are spawnable in a live session, and the
worker uses the same documented frontmatter plus write tools); the first live run of `amby-worker` from
`/amby.run` is the 019 dogfood gate. Only Claude documents a `model` key for agent files, so
`fleet.workerModel` is applied there and ignored elsewhere.

### Status notes (checked 2026-11-04)

- **Gemini CLI** is being transitioned to Antigravity CLI. Since 2026-06-18 it no longer serves free
  individual or Google AI Pro/Ultra users; it remains for Gemini Code Assist Standard/Enterprise
  licences and paid Gemini/Vertex API keys. The target stays for those users.
- **Antigravity CLI** reads `GEMINI.md` and `AGENTS.md`, and treats skills in `.agents/skills/` as
  slash commands. It does not document `.gemini/commands/*.toml` (it converts them with
  `agy plugin import gemini`).
- **Antigravity workflows are retired.** `.agents/workflows/*.md` stopped being indexed or run on
  2026-10-19; skills at `.agents/skills/<name>/SKILL.md` replace them. The `antigravity` and
  `antigravity-cli` targets now emit skills instead (feature 018), the same files as `codex` and `pi`.
- **Antigravity skills** (antigravity.google/docs/skills/): frontmatter is `name` (optional, lowercase
  and hyphens, defaults to the folder) and `description` (required). The CLI turns a skill into a slash
  command named after the skill (the page's example: `deploy-staging` → `/deploy-staging`), so AmbyKit's
  phases appear as `/amby-specify` etc. (dots become hyphens), not `/amby.specify`. The IDE lists skills
  in the agent panel's Customizations menu and picks them by description. The migration guide states the
  cutoff for the IDE and App and does not say whether the CLI is affected; both targets moved.
- **Shared skill files.** Codex, Pi and both Antigravity targets write one file set under
  `.agents/skills/`, differing only in the `--agent=<id>` the prompt reports. It is written once and
  carries the highest-ranked id: `codex`, then `antigravity`, then `antigravity-cli`. `ambykit check`
  names every owner. A skill file without AmbyKit's generated notice is never overwritten.
- **Stale workflows.** Files from earlier releases at `.agents/workflows/amby.<phase>.md` are left in
  place; `ambykit sync --prune-legacy` backs them up under `.amby/backups/` and removes only those
  that carry the generated notice (`ambykit restore <file>` brings one back).

### Out of scope (FR-002)

- **Amazon Q Developer CLI** is now Kiro CLI (docs.aws.amazon.com/amazonq/latest/qdeveloper-ug/upgrade-to-kiro.html), which the Kiro target covers.
- **Kiro CLI prompt files** (`.kiro/prompts/`): file format undocumented.
- **Pi prompt templates** with dotted names: undocumented.
- **LLxprt sub-agents:** there is no file format, only `/subagent save`.
- **Agent/persona files** for every new target: not emitted until the format is verified (feature 013).

## Gotchas the emitters encode

- **Claude Code does not read `AGENTS.md`.** Emit a `CLAUDE.md` whose first line is `@AGENTS.md` (or a
  symlink) so there's a single shared rules source. This bridge line is preserved (re-added if missing)
  when merging into an existing `CLAUDE.md`.
- **Rules files are merged, not overwritten.** Every rules file wraps AmbyKit's content in a
  `### AmbyKit usage` section so it can be spliced into a file the user already authored; only that
  section is AmbyKit's. (Command/prompt/skill/workflow files remain fully generated and overwritten.)
- **MCP top-level key differs**: `servers` (Copilot VS Code) vs `mcpServers` (Claude `.mcp.json`, Cursor,
  Copilot CLI, Antigravity) vs `mcp` / `mcp.servers` (OpenCode, version-dependent, not written). Copilot CLI's
  entry needs `type: "local"` and `tools`; the others use `type: "stdio"` (Antigravity has none).
- **MCP scope differs**: Copilot CLI uses a **user-level** file outside the repo, and the Antigravity IDE's
  documented global file is user-level too. AmbyKit writes the Copilot CLI file only with explicit consent
  (`--include-user`), never writes the Antigravity IDE's, and excludes user files from the "repo in sync"
  check. Antigravity CLI has a project file, `.agents/mcp_config.json`. Verified shapes and sources are in
  `specs/025-mcp-server/research.md`.
- **Scoped-instruction key differs**: Copilot `applyTo` vs Cursor `globs` (+ `alwaysApply`).
- **Command surface differs**: Copilot CLI has no `.prompt.md`; phases map to `SKILL.md`. Antigravity
  now uses skills (`.agents/skills/<name>/SKILL.md`); workflows (`.agents/workflows/*.md`, with a
  `// turbo` line) are retired and only Windsurf still emits `workflows`. Cursor CLI is rules-only.
- **OpenCode** uses plural dirs (`agents/`, `commands/`) and `provider/model-id` model strings.
- **Antigravity** dir is `.agents/` (plural); `.agent/` is legacy read-compat.
- **Codex** shares `.agents/skills/` with Antigravity — the files are identical apart from the
  self-report id and are written once (see the shared-file note above). Codex's skills
  frontmatter has no argument-placeholder key, so AmbyKit rewrites the neutral `$ARGUMENTS` token into
  prose rather than leaving a literal, un-substituted placeholder in the emitted `SKILL.md`. Codex's
  deprecated, user-level custom-prompts mechanism (`~/.codex/prompts/`, which does support
  placeholders) is intentionally not targeted — see `specs/008-codex-integration/spec.md` FR-003/
  FR-004. Codex also resolves nested `AGENTS.md`/`AGENTS.override.md` files per directory (closer
  wins) with a 32 KiB combined-size cap; AmbyKit does not special-case this, consistent with every
  other `AGENTS.md`-native tool.

## Project detection (`ambykit init`)

Without `--tools`, `init` keeps a configured project's tools; otherwise it selects every target whose project path is present
(the interactive picker preselects the same list). The paths are the per-tool locations in the matrices above
(`DETECTION_MARKERS` in `src/cli/init.ts`):

| Target | Detected from |
|---|---|
| `claude` | `.claude/`, `CLAUDE.md` |
| `copilot` | `.github/copilot-instructions.md`, `.github/prompts/`, `.github/instructions/` |
| `cursor` | `.cursor/` (shared with Cursor CLI, which reads the same rules) |
| `opencode` | `.opencode/`, `opencode.json` |
| `codex` | `.codex/` |
| `gemini` | `.gemini/`, `GEMINI.md` |
| `llxprt` | `.llxprt/`, `LLXPRT.md` |
| `qwen`, `kilo`, `augment`, `windsurf`, `kiro` | `.qwen/`, `.kilo/`, `.augment/`, `.windsurf/`, `.kiro/` |

Shared paths select nothing: `.agents/` (Codex, Pi, Antigravity), a bare `.github/`, and `AGENTS.md`. With no match the default
is `claude`, and `init` says so. For automated setups pass the targets explicitly, for example `--tools=cursor`.

## Agent detection (dashboard, feature 017)

The interactive dashboard shows which assistant works on which feature. Two signals, keyed by the
target ids above (`src/core/agents.ts`; a test keeps it in step with `TARGETS`):

- **Self-report (primary, every tool).** The specify, design, plan, tasks, implement and converge
  prompts run `ambykit activity <feature> --agent=$AGENT --phase=<phase>`. `BaseEmitter` replaces
  `$AGENT` with the emitter's `toolId`, so aliases report their emitter's id (`claude-vscode` →
  `claude`). The marker lands in `<checkout>/.amby/activity/` with a self-ignoring `.gitignore`.
  Claude Code restricts command tools through `allowed-tools`, so phases without `bash` get only
  `Bash(ambykit activity:*)` (Claude's documented prefix rule). No other tool emits a tool allowlist.
- **Process detection (fallback, CLI agents only; `--interactive` only).** Executables checked
  2026-10-26 (spec C-2):

| Target | Executable | Source |
|---|---|---|
| `claude` | `claude` (native and npm installs) | code.claude.com/docs/en/setup |
| `codex` | `codex` | learn.chatgpt.com/docs/codex/cli |
| `opencode` | `opencode`, or node running `opencode-ai` | opencode.ai/docs |
| `copilot-cli` | `copilot`, or node running `@github/copilot` | docs.github.com (Copilot CLI command reference) |
| `cursor-cli` | `cursor-agent`, or `agent` only when its path contains `cursor` | cursor.com/docs/cli/installation |
| `gemini` | `gemini`, or node running `@google/gemini-cli` | github.com/google-gemini/gemini-cli |
| `qwen` | `qwen`, or node running `@qwen-code/qwen-code` | github.com/QwenLM/qwen-code |
| `llxprt` | `llxprt`, or node running `@vybestack/llxprt-code` | github.com/vybestack/llxprt-code |
| `kiro` | `kiro-cli` | kiro.dev/docs/cli/ |
| `kilo` | `kilo`, or node running `@kilocode/cli` | kilo.ai/docs/cli |
| `augment` | `auggie`, or node running `@augmentcode/auggie` | docs.augmentcode.com/cli/overview |

IDE-hosted agents (`claude-vscode`, `copilot`, `cursor`, `antigravity`, `windsurf`) run inside the editor
process and can't be told apart, so they are self-report only. `pi` reports as `codex` (it shares the
Codex emitter) and its executable, `pi`, is too short to match by name. `antigravity-cli` has no documented executable
name yet, so it is also self-report only. Working directories come from `lsof` (macOS) or
`/proc/<pid>/cwd` (Linux). Windows exposes no cwd through CIM, so Windows detections are shown as
"unknown location", never tied to a feature.

**Icons (spec C-3).** Nerd Font glyphs are opt-in (`AMBYKIT_ICONS=nerd` or `--icons=nerd`) and
currently affect only the worktree tag, which uses Octicons `oct-git_branch` U+F418. Agent icons stay
Unicode in every mode: the brand glyphs (`cod-claude` U+EC82, `cod-openai` U+EC81) only arrived in
recent Nerd Fonts (present in v3.5.1), and older installs render them as empty boxes.

## Headless runners (`ambykit run`, feature 028)

`ambykit run` launches one assistant per lane without a person at the keyboard. Only a **verified** runner is
ever launched (Principle 4); the registry in `src/core/runners.ts` and this table carry the same rows, and a
test keeps them equal. A row becomes `verified` only after its command has run a real lane task on a live
install (the manual tasks T044 and T045 of spec 028), with the CLI version recorded.

| Runner | Command (prompt on stdin) | Exit behaviour | Reports usage | Status | Version |
| --- | --- | --- | --- | --- | --- |
| `claude` | `claude -p --permission-mode acceptEdits --allowedTools Bash(ambykit:*),PowerShell(ambykit:*),Bash(npm test:*),PowerShell(npm test:*),Bash(npx vitest:*),PowerShell(npx vitest:*),Bash(npm run typecheck:*),PowerShell(npm run typecheck:*) --output-format json` | 0 = finished its turn; non-zero, an error result or refused tools with tasks left open = failed | yes | verified | 2.1.332 |
| `codex` | `codex exec --sandbox workspace-write -c approval_policy="never" -c windows.sandbox="unelevated" --json -` | 0 = finished its turn; non-zero or a `turn.failed` event = failed | yes | unverified | — |

The `claude` command was changed after a live check on Windows (claude 2.1.332): plain `claude -p` exited 0 having
done nothing, because every edit and shell command needs an approval nobody gives headless. `acceptEdits` allows the
lane's file edits, the allowed tools add `ambykit` itself and the check commands in `fleet.allowedCommands`
(default `npm test`, `npx vitest`, `npm run typecheck`, so a worker runs the tests before it ticks a task and QA runs the
phase's Verify check), each as a prefix rule on Bash and on PowerShell (Windows); every other shell command stays
denied. `--output-format json` ends the run with one result object. `ambykit run` reads it: its usage is counted against
the token ceiling, and an error result, or refused tools with tasks left open, fails the lane even on exit 0. A QA or
architect job also gets `--add-dir <run directory>`, because it writes its verdict there, outside the lane checkout it
runs in.

The `codex` command was set after a live check on Windows (codex-cli 0.174.0; `specs/033-stable-run-and-plugin-api/verification/codex-windows.md`). Plain `codex exec -` exited 0 having done nothing:
its default sandbox is read-only. `--sandbox workspace-write` lets the lane write in its directory (plus each `--add-dir`
and the temp folders) and nowhere else, and `approval_policy="never"` hands a refused command back to the model instead
of waiting for a person. `windows.sandbox="unelevated"` is passed because the `elevated` Windows sandbox waited headless
with no event; the key is read only on Windows. Codex has **no per-command allow list**: a Codex lane may run any command
inside the sandbox, so `fleet.allowedCommands` is only named in its prompt, and the sandbox is what is enforced. `--json`
prints one event per line; `ambykit run` reads usage from `turn.completed` and fails the lane on `turn.failed`.
**Codex is not verified:** that `unelevated` sandbox blocks child processes (`spawn EPERM`), so a Codex lane cannot run
`npm test`, `npx vitest` or `node --test`, and QA fails every phase whose Verify line runs tests. `ambykit run` refuses
codex until a headless sandbox mode that allows child processes is recorded.

To confirm on a live install, per runner: the non-interactive flag, how the prompt is delivered (stdin, an
argument or a file), the permission or sandbox flags a headless edit needs, the exit codes, and whether usage
is reported (a token ceiling is enforced only for runners that report it). Until then `ambykit run --runners`
lists the runner as not runnable and `ambykit run <feature> --yes` refuses it with this reason.

## To verify against a live install

Docs conflicted on a couple of points; confirm before shipping those emitters:

- Antigravity `.agents/` vs `.agent/` default on the targeted version.
- Whether the `agy` CLI's `--output-format json` exists.
- Qwen Code reads `AGENTS.md` (true per its source, `memory-constants.ts`; its docs page says `QWEN.md`
  only). If a live install ignores it, add a `QWEN.md` pointer region (a one-override change).
- Gemini CLI loads `/amby.specify` from the emitted `.gemini/commands/amby.specify.toml` (SC-006).
  Waived: the CLI is now enterprise/API-key only (see the status notes above).
- Windsurf still reads `.windsurf/workflows/` on the current Devin Desktop build.

## Sources

Claude Code: code.claude.com/docs · OpenCode: opencode.ai/docs · Copilot: code.visualstudio.com/docs
and docs.github.com/copilot · Cursor: cursor.com/docs · Antigravity: antigravity.google/docs and
Google Cloud blog. Codex CLI: developers.openai.com/codex (skills, custom prompts, config reference,
AGENTS.md guide). Gemini CLI, LLxprt, Qwen Code, Kilo, Augment, Windsurf, Kiro and Pi: see the
"Sources" row of the additional-targets matrix. AGENTS.md standard: agents.md.

## Matrix rows for plugins

The matrix above is prose for people. A plugin (feature 027, stable from 2.0) records the same facts as
**data**, so the test kit in `@ambystech/ambykit/testkit` can check an emitter against them. One row
describes one target:

```json
{
  "target": "mytool",
  "commandSurface": "commands",
  "commandDir": ".mytool/commands",
  "fileTemplate": "amby.<phase>.md",
  "frontmatterKeys": ["description"],
  "sourceUrl": "https://example.com/docs/custom-commands"
}
```

| Field | Meaning |
|---|---|
| `target` | The target id the row describes. |
| `commandSurface` | `commands`, `skills`, `workflows` or `none` (rules-only: no command files). |
| `commandDir` | Directory holding the command files, relative to the project root. |
| `fileTemplate` | One command file's path under `commandDir`. `<phase>` is replaced by each phase id (`specify`, `plan`, …); a skills layout is `amby-<phase>/SKILL.md`. |
| `frontmatterKeys` | The exact, ordered keys the host documents: YAML `key:` lines, or TOML `key =` lines for `.toml` files. |
| `sourceUrl` | Where the row was verified. Principle 4: no row, no emit; a row without a source is a guess. |

`checkEmitterContract(target, row)` emits every phase and lists each difference: a wrong `commandSurface`
or `commandDir`, a missing or unexpected file, frontmatter keys that differ (grouped when many files
share the difference), a path outside the project, or `emit()` throwing. **A missing row fails.** An
official plugin ships its row as `matrix-rows.json` in its own repository; this document keeps only the
human-readable summary.
