import { expect, it } from "vitest";
import { buildEmittedFiles } from "../../../src/core/emit.js";
import type { CommandSpec, EmittedFile } from "../../../src/core/types.js";
import { BaseEmitter, TARGETS, type TargetDef } from "../../../src/emitters/index.js";
import { buildRegistry } from "../../../src/plugins/registry.js";
import { loadPlugins } from "../../../src/plugins/loader.js";
import { checkEmitterContract, type MatrixRow } from "../../../src/testkit/contract.js";
import { project } from "./project.js";

const row: MatrixRow = { target: "alpha", commandSurface: "commands", commandDir: ".x", fileTemplate: "amby.<phase>.md",
  frontmatterKeys: ["description"], sourceUrl: "docs/test.md" };
const specs: CommandSpec[] = [{ id: "test", name: "amby.test", description: "Test", body: "Test", phase: "test",
  argumentHint: "", reads: [], writes: [], allowedTools: [] }];

function target(id: string, file: EmittedFile, tool = id): TargetDef {
  class Stub extends BaseEmitter {
    readonly toolId = tool;
    readonly displayName = id;
    readonly commandSurface = "commands";
    readonly commandDir = ".x";
    protected commandFrontmatter(): [] { return []; }
    override emit() { return [file]; }
  }
  return { id, displayName: id, emitter: new Stub() };
}
const registry = (...defs: TargetDef[]) => buildRegistry(TARGETS, defs.map((t) => ({
  name: "ambykit-emitter-" + t.id, version: "1.0.0", targets: [t],
})));
const file: EmittedFile = { path: ".x/amby.test.md", scope: "project", contents: "---\ndescription: Test\n---\n" };
const alpha = target("alpha", file);

it("B75 rejects distinct emitters sharing a tool id and permits aliases of one instance", () => {
  const collision = registry(target("alpha", file, "codex"));
  expect(collision.collisions).toMatchObject([{ id: "alpha", with: "built-in" }]);
  expect(collision.pluginOfTool("codex")).toBeUndefined();
  expect(registry(alpha, { ...alpha, id: "alias", alias: true }).collisions).toEqual([]);
  expect(registry(alpha, target("beta", file, "alpha")).collisions).toHaveLength(1);
});

it.each(["./.x/amby.test.md", ".x/./amby.test.md", ".x\\amby.test.md"])("B76 resolves duplicate destinations at %s", (path) => {
  const { root } = project();
  const emit = (contents: string) => buildEmittedFiles(root, { version: "2", tools: ["alpha", "beta"], manageRules: false },
    registry(alpha, target("beta", { ...file, path, contents })));
  expect(() => emit("other")).toThrow(/collision.*alpha.*beta/i);
  expect(emit(file.contents)).toEqual([file]);
});

it("B77 isolates errors from plugin accessors and continues loading", async () => {
  const { root, write } = project();
  const names = ["ambykit-emitter-broken", "ambykit-emitter-alpha"];
  for (const name of names) {
    const dir = "node_modules/" + name + "/";
    write(dir + "package.json", JSON.stringify({ name, version: "1.0.0", ambykit: { pluginApi: "^2" } }));
    write(dir + "index.js", "");
  }
  const result = await loadPlugins(root, Object.fromEntries(names.map((n) => [n, "1.0.0"])), {
    importModule: async (url) => url.includes("emitter-broken") ?
      { default: { get targets() { throw Error("missing options"); } } } : { default: { targets: [alpha] } },
  });
  expect(result.failures).toMatchObject([{ name: names[0], reason: expect.stringMatching(/missing options/) }]);
  expect(result.loaded).toMatchObject([{ name: names[1] }]);
});

it("B78 requires a project command with closed YAML frontmatter", () => {
  const check = (f: EmittedFile) => checkEmitterContract(target("alpha", f), row, specs);
  expect(check(file)).toEqual([]);
  expect(check({ ...file, scope: "user" })).toContainEqual(expect.objectContaining({ kind: "missing-file" }));
  expect(check({ ...file, contents: "---\ndescription: Test\n" })).toContainEqual(expect.objectContaining({ kind: "frontmatter" }));
});

it("C12 applies the path rules to user destinations in the published contract kit", () => {
  const result = checkEmitterContract(target("alpha", { ...file, scope: "user", path: "../foreign" }), row, specs);
  expect(result).toContainEqual(expect.objectContaining({ kind: "escapes" }));
});
