# Upgrading from AmbyKit 1.x to 2.0

This guide takes a project that uses AmbyKit 1.x to 2.0, from start to finish. It covers every change that can need action
from you. For the full reference on the new spec format and `ambykit migrate`, see
[Migrating to the v2 spec format](./migration.md).

Most projects follow this path:

1. Move to Node 22.
2. Upgrade AmbyKit everywhere it reads your specs.
3. If you use Antigravity, install its plugin.
4. Migrate your specs with `ambykit migrate`.
5. Refresh your assistant's files and commit.

It usually takes a few minutes. Nothing is deleted, and every step can be checked before you commit.

## What changes in 2.0

| Change | Who needs to act | What to do |
|---|---|---|
| Node 22 or newer | Anyone on Node 20 or older, locally or in CI | Move to Node 22 ([step 1](#1-move-to-node-22)) |
| Spec format v2 | Every project with specs written by 1.x | Run `ambykit migrate` ([step 4](#4-migrate-your-specs)) |
| Config `schemaVersion` | Every project with `.amby/config.json` | Nothing by hand: `migrate` adds it |
| Antigravity is an official plugin | Projects that list `antigravity` or `antigravity-cli` | Install the plugin ([step 3](#3-antigravity-users-install-the-plugin)) |
| `ambykit run` is stable | Scripts and CI that call `ambykit run` or read `.amby/fleet/` | Rely only on [the stability contract](./stability.md) |
| Plugin API 2.0.0 is stable | Authors of emitter plugins | Declare `"pluginApi": "^2"` ([plugin authors](#plugin-authors)) |

Everything else keeps working as before: your prose, headings, checkboxes, `[P]` and `[US#]` tags, requirement and task IDs,
`plan.md`, `tests.md`, `ui.md` and your constitution are not touched.

## 1. Move to Node 22

AmbyKit 2.0 needs Node.js 22 or newer. Check your version:

```bash
node --version
```

Update your CI images too (for example `node-version: 22` in GitHub Actions). On an older Node, AmbyKit 2.0 exits with a
message naming the required version instead of running.

## 2. Upgrade AmbyKit everywhere first

**Upgrade every place that reads your specs before you commit migrated files**: your machine, CI, and your teammates.
A 1.x AmbyKit reads a v2 file without an error but loses story statuses, dependencies, file ownership and Verify results.
Its `analyze` would then list every story as ready to build.

```bash
npm install -g @ambystech/ambykit@2
ambykit --version
```

Or run `ambykit update`. When your CLI is behind, it installs the latest version and asks you to run it again.

If you pin AmbyKit in `package.json` or in CI, change the pin to `2.x`. If some reader has to stay on 1.x for a while, see
[Not everyone can upgrade at once](#not-everyone-can-upgrade-at-once).

## 3. Antigravity users: install the plugin

Skip this step if `.amby/config.json` does not list `antigravity` or `antigravity-cli`.

In 2.0 both Antigravity targets come from the official plugin `@ambystech/ambykit-emitter-antigravity`. The files it writes
are identical to 1.x, so your project has no diff afterwards.

1. Install the plugin in your project:

   ```bash
   npm install --save-exact @ambystech/ambykit-emitter-antigravity
   ```

2. List it in `.amby/config.json`, pinned to the exact version you installed (`npm ls @ambystech/ambykit-emitter-antigravity`
   shows it). The target ids do not change:

   ```json
   {
     "tools": ["claude", "antigravity", "antigravity-cli"],
     "plugins": { "@ambystech/ambykit-emitter-antigravity": "1.0.1" }
   }
   ```

Until you do, `sync`, `check` and `update` name the Antigravity target, print the two lines above, keep syncing your other
targets and exit non-zero. They never delete or rewrite the files Antigravity already has. A plugin is code that runs on your
machine: read [plugin trust](./plugin-trust.md) first.

Gemini CLI, LLxprt Code, Qwen Code, Kilo Code, Augment Code, Windsurf and Kiro stay bundled in 2.0. They print a one-line
notice naming the plugin that will replace each one later. Nothing to do yet.

## 4. Migrate your specs

Commit or stash your work first, so the migration is easy to review and to undo.

1. **Preview.** This writes nothing. It lists each file it would convert and each file it would skip, with the reason.

   ```bash
   ambykit migrate --dry-run
   ```

   Add `--diff` to see every change. Fix each skipped file using the table in
   [When it skips a file](./migration.md#when-it-skips-a-file), then preview again.

2. **Migrate.**

   ```bash
   ambykit migrate
   ```

   Use `ambykit migrate 023` to migrate one feature at a time. Running it again changes nothing. It also adds
   `"schemaVersion": 2` to `.amby/config.json` and keeps every other setting.

3. **Check the result.**

   ```bash
   git diff
   ambykit check
   ambykit analyze
   ```

   `check` lists any feature still on 1.x. `analyze` and `dashboard` read the migrated specs exactly as before.

What moves, in short: a story's priority, status, `depends-on` and `blocked-by` go to the spec's frontmatter. A task's files and
a phase's Verify result go to one `yaml` block at the end of each phase in `tasks.md`. Both files get `format: 2`. The
[before and after example](./migration.md#what-changes) shows a spec in both formats.

`migrate` only converts a file it can prove is safe. It reads every conversion back before writing it, writes each file once,
and leaves anything else untouched and listed. See [It is safe by construction](./migration.md#it-is-safe-by-construction).

## 5. Refresh your assistant's files and commit

The 2.0 phase prompts write v2 for new features and change statuses, file ownership and Verify results through `ambykit edit`.
Regenerate your assistant's files so they use the new prompts:

```bash
ambykit sync
ambykit check
```

Then commit the migrated specs, `.amby/config.json` and the regenerated files together.

From now on, don't edit the `files:` and `verify:` blocks or a story's status by hand. Use the writer, or let the phase prompts
do it:

```bash
ambykit edit files <feature> T### <path...>
ambykit edit verify <feature> <phase> --result=passed|failed|unverified
ambykit edit status <feature> US-# <status>
```

## Not everyone can upgrade at once

If a CI job or a teammate has to stay on 1.x for a while, migrate with dual-write instead:

```bash
ambykit migrate --dual-write
```

It keeps the 1.x lines and adds the v2 data, so both versions read the files. Dual-write files are a bridge: they cost more
tokens and every manual edit has to be made twice. Run `ambykit migrate` without the flag once everyone is on 2.x.

You can also wait: 2.0 still reads 1.x files, side by side with v2 files, until 2.1. Each command that finds 1.x files prints
one line with the count and how to migrate. Silence it with `"legacyWarning": false` in `.amby/config.json` or
`AMBYKIT_LEGACY_WARNING=0`. **2.1 stops reading 1.x files**, so migrate before you move to 2.1.

## Scripts that use `ambykit run`

`ambykit run` and its fleets are stable from 2.0. If a
script or CI job calls `run` or reads `.amby/fleet/`, rely only on what [the stability contract](./stability.md) lists: flags,
exit codes, printed lines, fleet state files and the directive protocol. A change to any of them now follows the deprecation
policy: a notice in a minor release, removal only in the next major.

New in 2.0: `ambykit run 030 031` (or `--all-ready`) runs several features as one fleet. A single feature runs as before.

## Plugin authors

The plugin API is stable from 2.0 (`PLUGIN_API_VERSION` is `2.0.0`).

- Declare `"ambykit": { "pluginApi": "^2" }` in your plugin's `package.json`. A plugin declaring `^1` still loads, with a
  one-line note.
- The old stability flag export is removed from the API. If your plugin read it, stop; nothing else changes.
- `MCP_SERVER_NAME` and `MCP_COMMAND` are new. A plugin that uses `MCP_COMMAND` must declare `^2`.

See [Write a plugin](./writing-a-plugin.md) and the [plugin API reference](./plugin-api.md).

## If something goes wrong

- **A file was skipped.** Fix it as the skip reason says, then run `ambykit migrate` again. Files already converted are
  reported as `already v2`.
- **A v2 file has an error.** `ambykit analyze` names the file and line and exits non-zero. Fix it, or restore the file from git
  and use `ambykit edit` instead of a hand edit.
- **You need to go back to 1.x.** Restore the spec and task files from before the migration commit
  (`git checkout <migration-commit>^ -- specs/`), then install 1.x. Both 1.6 and 2.0 read those files. Do not point a 1.x AmbyKit
  at v2 files.

## Checklist

- [ ] Node 22 or newer, locally and in CI
- [ ] AmbyKit 2.x on every machine and CI job that reads your specs
- [ ] Antigravity plugin installed and pinned (only if you use Antigravity)
- [ ] `ambykit migrate --dry-run` shows no skipped files
- [ ] `ambykit migrate`, then `ambykit check` and `ambykit analyze` are clean
- [ ] `ambykit sync`, then commit specs, config and generated files together
