#!/usr/bin/env node
// tsc leaves outputs for deleted sources behind. Refuse to package them or unrelated files.
// Do not clean a developer's checkout as a side effect of packing.
import { existsSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const unexpected = [];

function check(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) {
      check(file);
      continue;
    }
    const path = relative(dist, file);
    const source = path.replace(/\.(?:js(?:\.map)?|d\.ts)$/, ".ts");
    if (!entry.isFile() || source === path || !existsSync(join(root, "src", source))) unexpected.push(path);
  }
}

if (existsSync(dist)) check(dist);
if (!existsSync(dist) || unexpected.length > 0) {
  console.error("Cannot pack this dist/ directory. Build from a clean checkout first.");
  for (const path of unexpected) console.error("Unexpected output:", path);
  process.exitCode = 1;
}
