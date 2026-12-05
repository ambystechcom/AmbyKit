# Write a plugin

A step-by-step guide to an emitter plugin: a package that teaches `ambykit sync` a new assistant. You need AmbyKit 2.0 or later,
Node 22, and the assistant's own documentation for where it reads commands. The full reference is [`plugin-api.md`](./plugin-api.md);
a working example with three targets is [`examples/ambykit-emitter-example/`](../examples/ambykit-emitter-example/).

## 1. Find the host's facts first

Before any code, write down what the assistant documents, with a link:

- **Command surface:** does it read Markdown commands (`commands`), one `SKILL.md` per command (`skills`), workflows
  (`workflows`), or nothing but a rules file (`none`)?
- **Where:** the directory, relative to the project root, and the file name pattern.
- **Frontmatter:** the exact keys, in order (YAML `key:` or TOML `key =`).

Put them in a **matrix row**, one per target, in `matrix-rows.json`. The test kit checks your emitter against it, and a plugin
without a row cannot pass ("no row, no emit"):

```json
[
  {
    "target": "mytool",
    "commandSurface": "commands",
    "commandDir": ".mytool/commands",
    "fileTemplate": "amby.<phase>.md",
    "frontmatterKeys": ["description"],
    "sourceUrl": "https://mytool.example/docs/custom-commands"
  }
]
```

The fields are explained in [Matrix rows for plugins](./tool-compatibility.md#matrix-rows-for-plugins).

## 2. Create the package

The name must be `ambykit-emitter-<name>` (a scope is fine: `@acme/ambykit-emitter-mytool`). `ambykit.pluginApi` says which
plugin API versions you support:

```json
{
  "name": "ambykit-emitter-mytool",
  "version": "1.0.0",
  "type": "module",
  "main": "index.js",
  "ambykit": { "pluginApi": "^2" },
  "peerDependencies": { "@ambystech/ambykit": ">=2.0.0" }
}
```

## 3. Write the factory

The default export is a function. AmbyKit calls it with the extension points, so your class extends the running copy of AmbyKit,
never a second install. Return the targets you add:

```js
// index.js
export default function (api) {
  class MyToolEmitter extends api.BaseEmitter {
    toolId = "mytool";
    displayName = "My tool";
    commandSurface = "commands";
    commandDir = ".mytool/commands";

    // the ordered [key, value] pairs of the YAML frontmatter; yamlQuote makes a value safe YAML
    commandFrontmatter(spec) {
      return [["description", this.yamlQuote(spec.description)]];
    }
  }

  return { targets: [{ id: "mytool", displayName: "My tool", emitter: new MyToolEmitter() }] };
}
```

Pick the base class that matches the host:

| Host reads | Extend | You set |
|---|---|---|
| Markdown commands with frontmatter | `api.BaseEmitter` | `toolId`, `displayName`, `commandSurface`, `commandDir`, and `commandFrontmatter` |
| one `<dir>/<name>/SKILL.md` per command | `api.SkillsEmitter` | `toolId`, `displayName`, `commandDir` |
| TOML commands (`description` + `prompt`) | `api.TomlCommandEmitter` | `toolId`, `displayName`, `commandDir` |

Override only what differs (`commandFileName`, `renderCommand`, `transformBody`, `rulesFiles`, …; the list is in the
[reference](./plugin-api.md#extension-points)). Keep the output deterministic: no timestamps or random values, so a second
`sync` writes nothing.

## 4. Test it against the matrix row

`@ambystech/ambykit/testkit` emits every phase and compares the files with your row. It throws one error that lists every
difference, so it works under any test runner:

```js
// contract.test.mjs
import { readFileSync } from "node:fs";
import { assertEmitterContract, createPluginApi } from "@ambystech/ambykit/testkit";
import factory from "./index.js";

const rows = JSON.parse(readFileSync(new URL("./matrix-rows.json", import.meta.url), "utf8"));
const { targets } = factory(createPluginApi());
for (const target of targets) assertEmitterContract(target, rows.find((r) => r.target === target.id));
console.log("contract ok:", targets.map((t) => t.id).join(", "));
```

Install AmbyKit as a dev dependency (`npm install --save-dev @ambystech/ambykit`) and run `node contract.test.mjs`. It fails on a
wrong `commandSurface` or `commandDir`, a missing or extra file, frontmatter keys that differ, a path outside the project, or
`emit()` throwing.

## 5. Try it in a real project

In a project that already ran `ambykit init`:

1. Put the package in the project's `node_modules`: `npm install --save-exact ../ambykit-emitter-mytool` (or copy the folder to
   `node_modules/ambykit-emitter-mytool`).
2. In `.amby/config.json`, add the target and pin the plugin to its exact version:

   ```json
   { "tools": ["claude", "mytool"], "plugins": { "ambykit-emitter-mytool": "1.0.0" } }
   ```

3. Run `ambykit sync`. It prints `Plugin ambykit-emitter-mytool@1.0.0` and writes your files (here `.mytool/commands/amby.*.md`).
   Run it again: it must report nothing to write.

If the plugin is not loaded, `sync` says why: a pin that differs from the installed version, a `pluginApi` range that excludes the
running API, a missing package, or an error thrown by the factory. The other targets still sync.

## 6. Publish and share

Publish it to npm like any package (with provenance if you can). Then open a pull request that lists it under
[Community plugins](./plugins.md#community), and link the `sourceUrl` of each matrix row so others can check the facts.

Your users must read [plugin trust](./plugin-trust.md): a plugin runs on their machine with their permissions.

## Compatibility

- Declare `"pluginApi": "^2"`. A plugin written for the 1.x API (`^1`) still loads with a one-line note; declare `^2` once tested.
- Names listed in [`stability.md`](./stability.md) do not change incompatibly within 2.x. A change that would break one waits for
  plugin API 3.0, and `[plugin-api]` lines in `CHANGELOG.md` say when a release affects plugins.
