import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import matter from "gray-matter";
import { expect, it, vi } from "vitest";
import { parseRole } from "../../../src/core/roles.js";
import { parseDecision } from "../../../src/core/decisions.js";
import { readSpecMeta } from "../../../src/core/spec-format/meta.js";
import { readFeatures } from "../../../src/core/features.js";
import { readFlowInput } from "../../../src/core/fleet/flow-input.js";
import { buildEmittedFiles, assertInsideProject } from "../../../src/core/emit.js";
import { buildRegion, mergeRegion, REGION_HEADING } from "../../../src/core/merge.js";
import { mergeJsonEntry } from "../../../src/core/merge-json.js";
import { planConfigUpdate, writeConfigUpdate } from "../../../src/core/config.js";
import { planConfigUpgrade } from "../../../src/core/config-schema.js";
import type { EmittedFile } from "../../../src/core/types.js";
import { project } from "./project.js";

it.each([true, false])("B59 refuses a stale config plan (previously existed %s)", (exists) => {
  const { root, write, read } = project();
  const path = ".amby/config.json";
  if (exists) write(path, '{"tools":["codex"]}');
  const plan = planConfigUpdate(root, (raw) => ({ ...raw, tools: ["codex", "cursor"] }));
  if (!plan.ok) throw Error(plan.reason);
  const newer = '{"tools":["codex","claude"],"schemaVersion":3,"extra":"added"}';
  write(path, newer);
  expect(() => writeConfigUpdate(root, plan)).toThrow(/changed|edited|stale/);
  expect(read(path)).toBe(newer);
});

const big = '{"tools":["codex"],"id":9007199254740993,"big":1e999,"sub":[-0,1.2300]}';
const checkNumbers = (text: string) => {
  for (const token of ["9007199254740993", "1e999", "-0", "1.2300"]) expect(text).toContain(token);
};

it("B81 retains numeric tokens on config updates and upgrades", () => {
  const { root, write } = project();
  write(".amby/config.json", big);
  const update = planConfigUpdate(root, (raw) => ({ ...raw, tools: ["codex", "claude"] }));
  const upgrade = planConfigUpgrade(big);
  if (!update.ok || upgrade.action !== "write") throw Error("could not plan config");
  checkNumbers(update.text);
  checkNumbers(upgrade.text);
});

it("C14 keeps unrelated JSON numbers when changing a server", () => {
  const result = mergeJsonEntry(big, "mcpServers", "ambykit", { command: "ambykit" });
  if (result.action !== "updated") throw Error("expected an update");
  checkNumbers(result.contents);
  expect(JSON.parse(result.contents).mcpServers.ambykit.command).toBe("ambykit");
});

it("C01 metadata readers never select a language engine from a document", () => {
  const { root, write } = project();
  const engines = (matter as unknown as { engines: { javascript: { parse: (s: string) => unknown } } }).engines;
  const spy = vi.spyOn(engines.javascript, "parse").mockReturnValue({});
  try {
    for (const language of ["js", "javascript", "coffee"]) {
      const header = "---" + language + "\nmetadata\n---\n";
      expect(() => parseRole(header, "r.md")).toThrow();
      expect(() => parseDecision(header, "d.md")).toThrow();
      expect(readSpecMeta(header)).toEqual({});
      write("specs/001-a/spec.md", header + "### US-1 - Test\n");
      write("specs/001-a/ui.md", header + "UI\n");
      expect(readFeatures(root).features[0]?.artifacts.uiSignedOff).toBe(false);
      expect(readFlowInput(root, "001-a").specStatus).not.toBe("ready");
      expect(spy).not.toHaveBeenCalled();
    }
    expect(parseRole("---\nid: pm\nname: Manager\n---\nBody", "r.md").body).toBe("Body");
  } finally {
    spy.mockRestore();
  }
});

it("C02 refuses a project output through an existing junction before writing", () => {
  const { root } = project();
  const dir = join(root, "project");
  const sibling = join(root, "sibling");
  mkdirSync(dir);
  mkdirSync(sibling);
  symlinkSync(sibling, join(dir, ".claude"), "junction");
  expect(() => buildEmittedFiles(dir, { version: "2", tools: ["claude"] })).toThrow(/link|junction|outside/i);
});

it.each(["```", "~~~~"])("C04 excludes fenced examples delimited by %s and preserves the suffix verbatim", (fence) => {
  const before = fence + "md\r\n" + REGION_HEADING + "\r\nExample only\r\n" + fence + "\r\nNever remove me\r\n";
  const next = buildRegion(REGION_HEADING + "\nNew");
  const result = mergeRegion(before, next);
  expect(result.contents?.startsWith(before)).toBe(true);
  expect(mergeRegion(result.contents!, next).action).toBe("unchanged");
});

it("C04 stops at the fingerprint and still recognizes hand edits with an appended note", () => {
  const before = buildRegion(REGION_HEADING + "\nPrevious");
  const next = buildRegion(REGION_HEADING + "\nNew");
  const note = "\n- Keep this note\n\n";
  expect(mergeRegion(before + note, next).contents).toBe(next + note);
  expect(mergeRegion(before.replace("Previous", "Edited") + note, next).action).toBe("skipped");
});

it.each(["@{README.md}", "!{", "{{args}}"])("C08 rejects a reserved role name token %s", (token) => {
  expect(() => parseRole('---\nid: pm\nname: "Manager ' + token + '"\n---\nBody', "pm.md")).toThrow(/name/);
});

it.each([undefined, "other", "user"])("C12 rejects unsafe output in scope %s", (scope) => {
  const file = { path: "../outside", scope, contents: "text" } as EmittedFile;
  expect(() => assertInsideProject(file, "tool")).toThrow(/scope|outside/i);
  if (scope !== "user") expect(() => assertInsideProject({ ...file, path: "ok" }, "tool")).toThrow(/scope/i);
});
