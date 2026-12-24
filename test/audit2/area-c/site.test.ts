import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { buildEmittedFiles } from "../../../src/core/emit.js";
import { emitTarget, tempProject } from "../../helpers/emit-target.js";
import { pluginRegistry } from "../../../plugins/antigravity/test/helpers.js";
import { OpenCodeEmitter } from "../../../src/emitters/opencode.js";

const read = (file: string) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");

it("C20 the generated demo handles bad URLs and serves the root on Windows without listening publicly", () => {
  const root = mkdtempSync(join(tmpdir(), "ambykit-demo-"));
  mkdirSync(join(root, "scripts"));
  copyFileSync("scripts/demo-scaffold.mjs", join(root, "scripts/demo-scaffold.mjs"));
  const fixture = `
    import http from "node:http";
    import { syncBuiltinESMExports } from "node:module";
    import { scaffold } from "./scripts/demo-scaffold.mjs";
    scaffold();
    let handle, host;
    http.createServer = callback => {
      handle = callback;
      return { listen(port, address) { host = typeof address === "string" ? address : null; } };
    };
    syncBuiltinESMExports();
    await import("./.demo/server.mjs");
    const results = [];
    for (const url of ["/%", "/", "/index.html"]) {
      try {
        await handle({ url }, { writeHead(code) { results.push(code); return this; }, end() {} });
      } catch (e) { results.push(e.name); }
    }
    console.log(JSON.stringify({ results, host }));
  `;
  const demo = spawnSync(process.execPath, ["--input-type=module", "-e", fixture], { cwd: root, encoding: "utf8" });
  expect(demo.status, demo.stderr).toBe(0);
  expect(JSON.parse(demo.stdout)).toEqual({ results: [400, 200, 200], host: "127.0.0.1" });
});

it("C21 both compatibility matrices describe the actual command layout and MCP scopes", () => {
  expect(emitTarget("claude")[".claude/commands/amby.specify.md"]).toBeDefined();
  expect(new OpenCodeEmitter().mcpSkipReason()).toBeTruthy();
  const files = (tool: string) => buildEmittedFiles(tempProject(), {
    version: "0.0.0", tools: [tool], mcp: { enabled: true },
  }, pluginRegistry);
  expect(files("antigravity").some((f) => f.merge === "json")).toBe(false);
  const mcp = files("antigravity-cli").find((f) => f.merge === "json")!;
  expect(mcp.scope).toBe("project");
  for (const path of ["docs/tool-compatibility.md", "site/src/content/docs/cli/compatibility.mdx"]) {
    const source = read(path);
    expect(source, path).toContain(".claude/commands/amby.*.md");
    expect(source).not.toContain(".claude/commands/amby/*.md");
    const row = source.split("\n").find((line) => line.startsWith("| MCP file |"))!.split("|");
    expect(row[3]).toContain("not written");
    expect(row[8]).toContain("not written");
    expect(row[8]).toContain(mcp.path);
    expect(row[8]).toContain("project");
    expect(source).not.toContain("User-level MCP files (Copilot CLI, Antigravity)");
  }
});

it("C25 Specify displays both validated frontmatter lists", () => {
  const page = read("site/src/content/docs/workflow/specify.mdx");
  expect(page).toContain("reads: [.amby/constitution.md, .amby/config.json]");
  expect(page).toContain("<Artifacts reads={frontmatter.reads} writes={frontmatter.writes} />");
});
