import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { classify } from "../../../scripts/ci-changes.mjs";
import { pendingPlugins } from "../../../scripts/plugin-release.mjs";

const read = (file: string) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const ci = read(".github/workflows/ci.yml");
const publish = read(".github/workflows/publish-plugins.yml");
const scratch = () => mkdtempSync(join(tmpdir(), "ambykit-release-"));

it("C15 only valid plugin names reach the matrix, through a quoted variable", () => {
  for (const dir of ["alpha&beta", "not valid", "-flag", "alpha\nbeta"]) {
    expect(classify(["plugins/" + dir + "/file.md"])).toMatchObject({ code: true, plugins: [] });
  }
  expect(classify(["plugins/foo-2/file.md"])).toMatchObject({ code: false, plugins: ["foo-2"] });
  expect(read("scripts/ci-changes.mjs")).toContain('"--name-only", "-z"');
  expect(ci).not.toMatch(/run:.*\$\{\{ matrix\.plugin/);
  expect(ci).toContain("PLUGIN_DIR: plugins/${{ matrix.plugin }}");
  expect(ci).toContain('npx vitest run "$PLUGIN_DIR/"');
});

it("C16 plugin discovery rejects invalid name and version before any npm lookup", () => {
  const root = scratch();
  const dir = join(root, "plugins", "demo");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "tsconfig.json"), "{}");
  const name = "@ambystech/ambykit-emitter-demo";
  const lookup = vi.fn(() => true);
  for (const pkg of [{ name: "alpha&beta", version: "1.0.0" }, { name, version: "1.0.0 & beta" }, { name, version: 1 }, null]) {
    writeFileSync(join(dir, "package.json"), JSON.stringify(pkg));
    expect(pendingPlugins(root, lookup)).toEqual(["demo"]);
    expect(lookup).not.toHaveBeenCalled();
  }
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name, version: "1.2.3" }));
  expect(pendingPlugins(root, lookup)).toEqual([]);
  expect(lookup).toHaveBeenCalledExactlyOnceWith(name, "1.2.3");
  expect(read("scripts/plugin-release.mjs")).not.toMatch(/shell:\s*(win|true)/);
});

it("C17 package files exclude audit output while preserving CLI, exports and public docs", () => {
  const pkg = JSON.parse(read("package.json")) as { files: string[]; bin: Record<string, string>; exports: Record<string, string> };
  const ships = (file: string) => pkg.files.some((entry) => file === entry || file.startsWith(entry + "/"));
  for (const file of ["docs/audit-remediation/report.md", "docs/audit-remediation/proof.png", "docs/local-notes.md", "audit/secrets.json"]) {
    expect(ships(file), file).toBe(false);
  }
  for (const file of ["docs/tool-compatibility.md", "docs/artifacts/tasks.md", ...Object.values(pkg.bin), ...Object.values(pkg.exports)]) {
    expect(ships(file.replace(/^\.\//, "")), file).toBe(true);
  }
});

it("C17 prepack rejects a retired module or local evidence under dist without touching either", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  expect(pkg.scripts.prepack).toContain("node scripts/check-pack.mjs");
  const root = scratch();
  for (const dir of ["src", "dist", "scripts"]) mkdirSync(join(root, dir));
  writeFileSync(join(root, "scripts/check-pack.mjs"), read("scripts/check-pack.mjs"));
  writeFileSync(join(root, "src/index.ts"), "");
  for (const file of ["index.js", "index.js.map", "index.d.ts"]) writeFileSync(join(root, "dist", file), "");
  const run = () => spawnSync(process.execPath, ["scripts/check-pack.mjs"], { cwd: root, encoding: "utf8" });
  expect(run().status).toBe(0);
  for (const file of ["retired.js", "retired.d.ts", "retired.js.map", "report.txt"]) {
    writeFileSync(join(root, "dist", file), "sentinel");
    const result = run();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(file);
    expect(read(join(root, "dist", file))).toBe("sentinel");
  }
});

// Execute the real workflow block with local stubs. Never contact GitHub or the registry.
function shell(script: string) {
  const bin = process.platform === "win32" ? join(process.env.ProgramFiles!, "Git", "bin", "bash.exe") : "bash";
  return spawnSync(bin, ["--noprofile", "--norc", "-eo", "pipefail", "-c", "PATH=/usr/bin:$PATH\n" + script], { cwd: scratch(), encoding: "utf8" });
}

function block(workflow: string, name: string): string {
  const step = workflow.split("- name: " + name)[1]!.split("\n      - ")[0]!;
  return step.split("run: |\n")[1]!.split(/\n(?= {0,9}\S)/)[0]!.replace(/^          /gm, "");
}

it("C18 a manual retry recovers the published commit, never an unrelated HEAD", () => {
  const step = publish.split("- name: Tag and release")[1]!;
  expect(step).not.toContain("if: steps.published.outputs.exists != 'true'");
  expect(publish.split("- name: Publish\n")[1]!.split("run:")[0]).toContain("if: steps.published.outputs.exists != 'true'");
  const commit = "a".repeat(40);
  const recover = (head: string, exists = false, tag = "", ancestor = true, published = true) => shell(`
    NAME=demo PKG=demo VER=1.0.0 GITHUB_SHA=${"b".repeat(40)} PUBLISHED=${published}
    function gh { if [[ "$2" == view ]]; then return ${exists ? 0 : 1}; fi; echo "$@"; }
    function npm { [[ "$1" == view && "$3" == gitHead ]] || exit 9; echo "${head}"; }
    function git {
      case "$1" in
        merge-base) return ${ancestor ? 0 : 1} ;;
        rev-parse) [[ -n "${tag}" ]] || return 1; echo "${tag}" ;;
        *) return 9 ;;
      esac
    }
    ${block(publish, "Tag and release")}
  `);
  const retry = recover(commit);
  expect(retry.status, retry.stderr).toBe(0);
  expect(retry.stdout).toContain("release create plugin/demo/v1.0.0 --target " + commit);
  expect(recover("", true).stdout).not.toContain("release create");
  expect(recover("").status).not.toBe(0);
  expect(recover(commit, false, "c".repeat(40)).status).not.toBe(0);
  expect(recover(commit, false, "", false).status).not.toBe(0);
  expect(recover("", false, "", true, false).stdout).toContain("--target " + "b".repeat(40));
});

it("C19 the old-Node step requires both the diagnostic and a failing exit", () => {
  const script = block(ci, "Node 20 prints the required-version message and exits non-zero");
  const run = (code: number, message = "Node.js 22 or newer") =>
    shell(`function node { echo "${message}"; return ${code}; }\n${script}`);
  const correct = run(1);
  expect(correct.status, correct.stderr).toBe(0);
  expect(run(0).status).not.toBe(0);
  expect(run(1, "NodeXjs 22 or newer").status).not.toBe(0);
});
