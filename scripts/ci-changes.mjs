#!/usr/bin/env node
/**
 * Decide which CI jobs a change needs (see .github/workflows/ci.yml).
 *
 *   node scripts/ci-changes.mjs classify <base> <head>   # GitHub outputs: code, site, docs, selfhost, plugins
 *   node scripts/ci-changes.mjs tests <docs|selfhost>    # the test files that read that group's files, one per line
 *
 * Groups:
 *   site      the docs site and what it renders from (prompts, the emitter registry, the docs-sync check): build the site
 *   docs      docs/, public/, the root Markdown files and LICENSE: the docs-sync check and the tests that read them
 *   selfhost  specs/, .amby/, AGENTS.md, CLAUDE.md: build, sync --check, analyze and the tests that read them
 *   plugins   plugins/<name>/: that plugin's build and tests
 *   code      anything else: the full matrix (which already covers docs, selfhost and plugins)
 * A file can be in two groups (src/prompts/ is code and site). With no usable base (a new branch), everything is code.
 */
import { execFileSync } from "node:child_process";
import { parsePluginName } from "./plugin-release.mjs";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SITE = [/^site\//, /^src\/prompts\//, /^src\/emitters\/index\.ts$/, /^scripts\/check-docs-sync\.mjs$/, /^scripts\/check-site-dist\.mjs$/];
const DOCS = [/^docs\//, /^public\//, /^[^/]+\.md$/, /^LICENSE$/];
const SELFHOST = [/^specs\//, /^\.amby\//, /^AGENTS\.md$/, /^CLAUDE\.md$/];
const PLUGIN = /^plugins\/([^/]+)\//;

/** What a test file must mention to count as reading a group's files. */
export const TEST_PATTERNS = {
  docs: /README\.md|CHANGELOG\.md|SECURITY\.md|CONTRIBUTING\.md|LICENSE|docs\/|check-docs-sync/,
  selfhost: /specs\/|["']specs["']|\.amby\/|AGENTS\.md|CLAUDE\.md/,
};

const any = (res, p) => res.some((re) => re.test(p));

/** Pure: sort changed paths into the groups above. */
export function classify(paths) {
  const out = { code: false, site: false, docs: false, selfhost: false, plugins: [] };
  for (const p of paths) {
    const plugin = PLUGIN.exec(p);
    if (any(SITE, p)) out.site = true;
    if (plugin && parsePluginName(plugin[1]).ok) {
      if (!out.plugins.includes(plugin[1])) out.plugins.push(plugin[1]);
    } else if (any(SELFHOST, p)) {
      out.selfhost = true;
    } else if (any(DOCS, p)) {
      out.docs = true;
    } else if (!p.startsWith("site/")) {
      out.code = true;
    }
  }
  out.plugins.sort();
  return out;
}

function changedFiles(base, head) {
  if (!base || /^0+$/.test(base)) return null;
  try {
    return execFileSync("git", ["diff", "--name-only", "-z", `${base}...${head}`], { encoding: "utf8" }).split("\0").filter(Boolean);
  } catch {
    return null;
  }
}

function testFiles(root, re) {
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name !== "fixtures") walk(full);
      } else if (name.endsWith(".test.ts") && re.test(readFileSync(full, "utf8"))) {
        found.push(relative(root, full).replaceAll("\\", "/"));
      }
    }
  };
  walk(join(root, "test"));
  return found.sort();
}

function main([cmd, a, b]) {
  if (cmd === "classify") {
    const files = changedFiles(a, b);
    const r = files ? classify(files) : { code: true, site: true, docs: false, selfhost: false, plugins: [] };
    console.log(`code=${r.code}\nsite=${r.site}\ndocs=${r.docs}\nselfhost=${r.selfhost}\nplugins=${JSON.stringify(r.plugins)}`);
    return 0;
  }
  if (cmd === "tests" && TEST_PATTERNS[a]) {
    const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
    console.log(testFiles(root, TEST_PATTERNS[a]).join("\n"));
    return 0;
  }
  console.error("usage: ci-changes.mjs classify <base> <head> | tests <docs|selfhost>");
  return 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exit(main(process.argv.slice(2)));
