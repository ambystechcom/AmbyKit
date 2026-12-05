# Plugins

A plugin adds an **emitter target** to AmbyKit: a new assistant that `ambykit sync` writes native command files for. The core
stays small, and an assistant AmbyKit does not bundle can still get the full workflow. The plugin API is **stable from 2.0**
([`stability.md`](./stability.md)).

| I want to… | Read |
|---|---|
| see which plugins exist | [Available plugins](#available-plugins), below |
| install and use one | [Use a plugin](#use-a-plugin), below, then [plugin trust](./plugin-trust.md) |
| write one | [Write a plugin](./writing-a-plugin.md), step by step |
| look up the API | [Plugin API reference](./plugin-api.md) |
| release an official plugin (maintainers) | [Releasing an official plugin](./plugins-release.md) |

## Available plugins

### Official

Official plugins live in this repository under `plugins/`, follow the same review and tests as the core, and are published to
npm with provenance.

| Plugin | Targets | Assistant | Since |
|---|---|---|---|
| [`@ambystech/ambykit-emitter-antigravity`](https://www.npmjs.com/package/@ambystech/ambykit-emitter-antigravity) | `antigravity`, `antigravity-cli` | Google Antigravity (IDE) and its `agy` CLI | AmbyKit 2.0 (the targets left the core) |

### Moving to plugins

These targets are still bundled in 2.0, and `sync` prints a one-line note for each. They are planned as official plugins named
`@ambystech/ambykit-emitter-<id>`; until a package is published, keep using the bundled target.

| Target | Assistant |
|---|---|
| `gemini` | Gemini CLI |
| `windsurf` | Windsurf |
| `qwen` | Qwen Code |
| `kiro` | Kiro |
| `kilo` | Kilo Code |
| `augment` | Augment Code |
| `llxprt` | LLxprt Code |

### Community

None listed yet. Wrote one? Open a pull request that adds a row here (package name, targets, assistant, link to its matrix row
source). A listing is not an endorsement: read [plugin trust](./plugin-trust.md) before you install any plugin.

## Use a plugin

1. Install it in the project, at an exact version (AmbyKit looks only in the project's own `node_modules`):

   ```bash
   npm install --save-exact @ambystech/ambykit-emitter-antigravity
   ```

2. List it in `.amby/config.json`, pinned to the version npm installed, and add its targets to `tools`:

   ```json
   {
     "tools": ["claude", "antigravity-cli"],
     "plugins": { "@ambystech/ambykit-emitter-antigravity": "1.0.1" }
   }
   ```

   The pin must equal the installed version (`npm ls @ambystech/ambykit-emitter-antigravity` shows it): a different version is
   refused, and so is a package that is not listed.

3. Run `ambykit sync`. It prints each loaded plugin as `name@version`; a second `sync` writes nothing.

A plugin is JavaScript that runs inside `ambykit sync` with your permissions. **There is no sandbox**: see
[plugin trust](./plugin-trust.md). AmbyKit never installs a plugin for you and never writes a user-level file without
`--include-user`.

## What a plugin cannot do

- Override a built-in target or another plugin's target: a clashing id is reported and not registered.
- Write outside the project: a project file path must be relative and stay inside the project root, or the whole sync fails.
- Break the other targets: a plugin that fails to load is reported, the rest still sync, and `sync` exits 1.

Roles, phases and templates are not extensible by plugins in 2.0; a plugin adds targets only.
