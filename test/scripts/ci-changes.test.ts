import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs script without types
import { classify } from "../../scripts/ci-changes.mjs";

describe("ci-changes classify", () => {
  it("site only: builds the site, nothing else", () => {
    expect(classify(["site/src/content/docs/start/getting-started.mdx"])).toEqual({
      code: false, site: true, docs: false, selfhost: false, plugins: [],
    });
  });

  it("docs, README, root Markdown and public/ are docs", () => {
    const r = classify(["docs/plugins.md", "README.md", "SECURITY.md", "public/readme/workflow-dark.png", "LICENSE"]);
    expect(r).toMatchObject({ code: false, docs: true, site: false, selfhost: false });
  });

  it("specs, .amby, AGENTS.md and CLAUDE.md are selfhost", () => {
    const r = classify(["specs/034-release-2-0/tasks.md", ".amby/templates/spec.md", "AGENTS.md", "CLAUDE.md"]);
    expect(r).toMatchObject({ code: false, docs: false, selfhost: true });
  });

  it("plugins are listed by directory, once each", () => {
    const r = classify(["plugins/antigravity/src/index.ts", "plugins/antigravity/README.md", "plugins/foo/package.json"]);
    expect(r).toMatchObject({ code: false, docs: false, plugins: ["antigravity", "foo"] });
  });

  it("source, tests, scripts and workflows are code", () => {
    for (const p of ["src/core/graph.ts", "test/core/graph.test.ts", "package.json", ".github/workflows/ci.yml", "scripts/release-gate.mjs"]) {
      expect(classify([p]).code, p).toBe(true);
    }
  });

  it("a prompt change is code and site", () => {
    expect(classify(["src/prompts/specify.md"])).toMatchObject({ code: true, site: true });
  });

  it("generated tool files are code (sync --check runs in the full matrix)", () => {
    expect(classify([".claude/commands/amby.specify.md"]).code).toBe(true);
  });
});
