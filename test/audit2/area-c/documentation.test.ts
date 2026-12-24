import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// These contracts have two published entry points. Keep the essential terms findable in both.
const trust = ["docs/plugin-trust.md", "plugins/index"] as const;
const api = ["docs/plugin-api.md", "plugins/writing"] as const;
const tools = ["docs/tool-compatibility.md", "cli/compatibility"] as const;
const migration = ["docs/migration.md", "start/upgrading"] as const;

function documented(ids: string, [doc, page]: readonly [string, string], ...terms: RegExp[]) {
  it.each([doc, `site/src/content/docs/${page}.mdx`])(`${ids} in %s`, (file) => {
    const text = readFileSync(file, "utf8").replace(/\s+/g, " ");
    for (const term of terms) expect(term.test(text), `${file} missing ${term}`).toBe(true);
  });
}

for (const pair of [trust, api]) {
  documented("C02", pair, /symlink|symbolic link/i, /junction/i, /hard link/i);
  documented("C12", pair, /scope: "project"/, /scope: "user"/, /--include-user/, /`\.\.`/);
  documented("B75", pair, /toolId/, /same emitter (object|instance)/i);
  documented("B76", pair, /normali[sz]/i, /Windows/, /merge/i);
}

documented("B78", api, /project-scoped command/i, /clos(e|ing).*?---/i, /ordered|in order/i);
documented("C01", tools, /YAML only/i, /javascript/i, /---/);
documented("C08", tools, /role name/i, /@\{/, /!\{/, /\{\{args\}\}/);
documented("C04", tools, /fingerprint footer/i, /hand-edited/i, /fenced/i);
documented("C11", tools, /`CLAUDE\.md`.*?direct symlink.*?`AGENTS\.md`/i, /once/i);
documented("C14", tools, /MCP/, /9007199254740993/);
documented("B81", migration, /config\.json/, /1\.2300/, /-0/);
documented("B52", migration, /fenced/i, /annotation/i, /mixed line endings/i);
documented("B53", migration, /verify/i, /failure reason/i, /dual-write/);
documented("B56", migration, /malformed/i, /stories/, /file and line/i);
documented("B57 B58 B59", migration, /changed after/i, /ambykit edit/, /config\.json/, /migrate --dry-run/);
documented("B62", migration, /hard links/i, /lock/i);
