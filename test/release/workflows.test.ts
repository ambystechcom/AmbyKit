import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 034:FR-007, FR-008, FR-009 — the release-process statements of the spec, checked against the workflow files as text
 * (Principle 4: a statement about the release process is checked, not remembered).
 */
const wf = (name: string) => readFileSync(resolve(__dirname, "..", "..", ".github", "workflows", name), "utf8").replace(/\r\n/g, "\n");
const ci = wf("ci.yml");
const publish = wf("publish.yml");

/** The text of one job in ci.yml, from its `  name:` line to the next top-level job. */
const job = (name: string): string => {
  const start = ci.indexOf(`\n  ${name}:\n`);
  const next = ci.slice(start + 1).search(/\n  [a-z-]+:\n/);
  return next < 0 ? ci.slice(start) : ci.slice(start, start + 1 + next);
};

describe("CI (034, US-4)", () => {
  it("034:FR-007: the build matrix is Linux, macOS and Windows on Node 22", () => {
    expect(job("build")).toMatch(/os: \[ubuntu-latest, windows-latest, macos-latest\]/);
    const versions = [...job("build").matchAll(/node-version: (\S+)/g)].map((m) => m[1]);
    expect(versions[0]).toBe("22");
    expect(ci).not.toMatch(/node-version: \[/); // no node-version matrix
  });

  it("034:FR-007: Node 20 appears exactly once, as the negative check of the required-version message (D-1)", () => {
    const versions = [...ci.matchAll(/node-version: (\S+)/g)].map((m) => m[1]);
    expect(versions.filter((v) => v !== "22")).toEqual(["20"]);
    expect(job("build")).toContain("node-version: 20");
    const build = job("build");
    const after20 = build.slice(build.indexOf("node-version: 20"));
    // Nothing that builds, tests or publishes runs after Node 20 is set up: only the one check step.
    expect(after20).not.toMatch(/npm (ci|test|run|publish)/);
    expect(after20.match(/- name:/g)).toHaveLength(1);
    expect(after20).toContain('grep -q "Node.js 22 or newer"');
    expect(after20).toContain('test "$code" -ne 0');
  });
});

describe("publish (034, US-4, US-6)", () => {
  it("034:FR-008: the tag must equal the package version", () => {
    expect(publish).toContain("name: Verify tag matches package version");
    expect(publish).toMatch(/TAG=\$\{GITHUB_REF_NAME#v\}[\s\S]*"\$PKG" != "\$TAG"/);
  });

  it("034:FR-008: trusted publishing with provenance and no stored token", () => {
    expect(publish).toMatch(/permissions:[\s\S]*id-token: write/);
    const code = publish.split("\n").filter((l) => !l.trimStart().startsWith("#")).join("\n");
    expect(code).not.toMatch(/NODE_AUTH_TOKEN|NPM_TOKEN|secrets\./);
    expect(publish).toContain("environment: Prod");
  });

  it("034:FR-008: plugin tags are ignored by the core workflow", () => {
    expect(publish).toContain("!startsWith(github.event.release.tag_name, 'plugin/')");
  });

  it("034:FR-009: the dist-tag comes from release-tag.mjs and is passed to npm publish", () => {
    expect(publish).toMatch(/id: disttag\n\s+run: echo "tag=\$\(node scripts\/release-tag\.mjs\)" >> "\$GITHUB_OUTPUT"/);
    expect(publish).toContain('npm publish --access public --tag "${{ steps.disttag.outputs.tag }}"');
    expect(publish.match(/npm publish/g)).toHaveLength(1);
  });

  it("034:FR-004: the release gate runs before publishing", () => {
    const gate = publish.indexOf("node scripts/release-gate.mjs");
    expect(gate).toBeGreaterThan(0);
    expect(gate).toBeLessThan(publish.indexOf("npm publish --access"));
    expect(gate).toBeGreaterThan(publish.indexOf("name: Build"));
  });
});

describe("jobs chosen by what changed", () => {
  it("one CI workflow: specs.yml is folded into ci.yml, which runs on every push to main and every pull request", () => {
    expect(existsSync(resolve(__dirname, "..", "..", ".github", "workflows", "specs.yml"))).toBe(false);
    expect(ci).not.toContain("paths-ignore");
    expect(ci).toContain("node scripts/ci-changes.mjs classify");
  });

  it("the full matrix runs only when code changed; the light jobs skip when it did", () => {
    expect(job("build")).toContain("if: needs.changes.outputs.code == 'true'");
    for (const j of ["docs", "selfhost", "plugins"]) expect(job(j)).toContain("needs.changes.outputs.code != 'true'");
    expect(job("build")).toContain("npm test");
  });

  it("a specs or .amby change builds, checks the generated files, runs analyze and the tests that read them", () => {
    for (const step of ["npm ci", "npm run build", "dist/cli/index.js sync --check", "dist/cli/index.js analyze", "ci-changes.mjs tests selfhost"]) {
      expect(job("selfhost")).toContain(step);
    }
  });

  it("a site change builds the site; a docs change runs the docs-sync check; a plugin change runs that plugin's tests", () => {
    expect(job("site")).toContain("npm run build");
    expect(job("docs")).toContain("node scripts/check-docs-sync.mjs");
    expect(job("plugins")).toContain("npx vitest run plugins/${{ matrix.plugin }}/");
  });

  it("ci-ok fails when any job that ran failed or was cancelled", () => {
    expect(job("ci-ok")).toContain("if: always()");
    expect(job("ci-ok")).toContain("contains(needs.*.result, 'failure')");
  });
});
