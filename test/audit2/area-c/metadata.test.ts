import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import matter from "gray-matter";
import { describe, expect, it, vi } from "vitest";
import { parseCommandSpec } from "../../../src/core/command-spec.js";

const languages = ["js", "javascript", "coffee"];
const yaml = "\uFEFF---\r\nid: one\r\nname: amby.one\r\ndescription: Test\r\nphase: one\r\n---\r\nA\r\nB\r\n";

describe("C01 neutral prompts", () => {
  it("reads YAML and keeps normalized body text", () => {
    expect(parseCommandSpec(yaml, "one.md")).toMatchObject({ id: "one", name: "amby.one", body: "A\nB" });
  });

  it.each(languages)("rejects %s before dispatching to an engine", (language) => {
    type Engine = { parse: (text: string) => unknown };
    const engines = (matter as unknown as { engines: { javascript: Engine; coffee?: Engine } }).engines;
    const spy = vi.spyOn(engines.javascript, "parse").mockReturnValue({});
    const original = engines.coffee;
    engines.coffee = { parse: spy };
    try {
      const parse = () => parseCommandSpec(`---${language}\nmetadata\n---\n`, "one.md");
      expect(parse).toThrow(/one\.md/);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      if (original) engines.coffee = original;
      else delete engines.coffee;
      spy.mockRestore();
    }
  });

  it("requires a complete closing line", () => {
    expect(() => parseCommandSpec(yaml.replace("---\r\nA", "---suffix\r\nA"), "one.md")).toThrow(/one\.md.*closed/);
  });
});

// Run the real source-only check with just one input substituted in the child.
// Stub every selectable language under test before the script reads anything.
const harness = String.raw`
  import fs from "node:fs";
  import { createRequire, syncBuiltinESMExports } from "node:module";
  import { pathToFileURL } from "node:url";
  const [, script, file, mode] = process.argv;
  const matter = createRequire(script)("gray-matter");
  const spy = () => { console.error("engine called"); return {}; };
  matter.engines.javascript.parse = spy;
  matter.engines.coffee = { parse: spy };
  const read = fs.readFileSync;
  fs.readFileSync = (path, ...args) => {
    const text = read(path, ...args);
    if (path !== file) return text;
    console.error("fixture read");
    if (mode === "valid") return "\uFEFF" + text.replace(/\r?\n/g, "\r\n");
    if (mode === "bad-close") return text.replace(/\n---/, "\n---suffix");
    if (mode === "bad-yaml") return "---\nphase: [\n---\n";
    if (mode === "list") return "---\n- entry\n---\n";
    return "---" + mode + "\nmetadata\n---\n";
  };
  syncBuiltinESMExports();
  await import(pathToFileURL(script).href);
`;

describe.each(["src/prompts/specify.md", "site/src/content/docs/workflow/specify.mdx"])("C01 docs check for %s", (file) => {
  function run(mode: string) {
    const cwd = mkdtempSync(join(tmpdir(), "ambykit-docs-check-"));
    try {
      const result = spawnSync(process.execPath, [
        "--input-type=module", "-e", harness, resolve("scripts/check-docs-sync.mjs"), resolve(file), mode,
      ], { cwd, encoding: "utf8" });
      expect(result.stderr).toContain("fixture read");
      return result;
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }

  it("accepts ordinary YAML with a BOM and CRLF", () => {
    const result = run("valid");
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("docs in sync");
  });

  it.each([...languages, "bad-close", "bad-yaml", "list"])("refuses %s and names the file", (mode) => {
    const result = run(mode);
    expect(result.stderr).not.toContain("engine called");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(basename(file));
    expect(result.stderr).toContain("YAML");
  });
});
