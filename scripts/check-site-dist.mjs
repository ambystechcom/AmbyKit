#!/usr/bin/env node
/**
 * Checks on the built documentation site (site/dist), run after `npm --prefix site run build`:
 *   node scripts/check-site-dist.mjs [site/dist]
 * Exit 0 when every check passes, 1 otherwise. Each check names the audit finding (2026-12-23) it guards.
 *
 * - Copy buttons carry one task each (E01, E13): no payload mixes an install with an init, or a preview with `--yes`.
 * - Getting started offers the two setup paths and the first spec as linkable sections (E01, E12).
 * - No page skips a heading level inside <main> (E04).
 * - The homepage title is not the brand twice (E02); each assistant card opens its own existing section (E03).
 * - The workflow overview says design runs when the feature has a user interface, in the text and the legend (E06).
 * - Wide matrices have row headers and a focusable scroller (E10); a page with no sections shows no table of contents (E12).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const dist = process.argv[2] ?? join(process.cwd(), "site", "dist");
const errors = [];
const fail = (id, msg) => errors.push(`[${id}] ${msg}`);

const decode = (s) =>
  s
    .replace(/\u007f/g, "\n")
    .replace(/&#x7f;/gi, "\n")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

function pages(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...pages(p));
    else if (name.endsWith(".html")) out.push(p);
  }
  return out;
}

const html = new Map(pages(dist).map((p) => ["/" + relative(dist, p).split(sep).join("/").replace(/index\.html$/, ""), readFileSync(p, "utf8")]));
if (!html.has("/")) {
  console.error(`No site build at ${dist}; run npm --prefix site run build first.`);
  process.exit(1);
}
const page = (url) => html.get(url) ?? (fail("site", `missing page ${url}`), "");
const copies = (text) => [...text.matchAll(/data-code="([^"]*)"/g)].map((m) => decode(m[1]));

// E01 / E13: one task per copy button.
for (const [url, text] of html) {
  for (const code of copies(text)) {
    const commands = code.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#"));
    if (commands.some((l) => /npm install -g/.test(l)) && commands.some((l) => /\binit\b/.test(l))) fail("E01", `${url}: one copy button installs and initializes: ${JSON.stringify(code)}`);
    if (commands.some((l) => /^ambykit run\b/.test(l.trim())) && commands.length > 1 && commands.some((l) => /--yes\b/.test(l))) {
      fail("E13", `${url}: a run copy button mixes a launch (--yes) with other commands: ${JSON.stringify(code)}`);
    }
  }
}
const gs = page("/start/getting-started/");
const gsCodes = copies(gs);
for (const want of ["npm install -g @ambystech/ambykit", "ambykit init --tools=claude,cursor", "npx @ambystech/ambykit init --tools=claude,cursor"]) {
  if (!gsCodes.includes(want)) fail("E01", `getting started has no copy button for exactly ${JSON.stringify(want)}`);
}
if (!copies(page("/cli/fleet/")).includes("ambykit run 028")) fail("E13", "the CLI fleet page has no copy button for the bare preview `ambykit run 028`");

// E12: Getting started has linkable sections for each path and the first spec.
for (const id of ["option-a-install-the-cli", "option-b-run-with-npx", "your-first-spec"]) {
  if (!new RegExp(`<h2[^>]*id="${id}"`).test(gs)) fail("E12", `getting started has no <h2 id="${id}">`);
}

// E04: heading levels inside <main> never skip one.
for (const [url, text] of html) {
  const main = text.slice(text.indexOf("<main"), text.indexOf("</main>"));
  const levels = [...main.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] > levels[i - 1] + 1) {
      fail("E04", `${url}: heading jumps from h${levels[i - 1]} to h${levels[i]}`);
      break;
    }
  }
}

// E02 / E03: the homepage.
const home = page("/");
const title = /<title>([^<]*)<\/title>/.exec(home)?.[1] ?? "";
if (/^AmbyKit \| AmbyKit$/.test(title) || !title.includes("|")) fail("E02", `homepage title is ${JSON.stringify(title)}`);
const cards = [...home.matchAll(/<a class="ak-toolcard" href="([^"]*)"/g)].map((m) => m[1]);
if (cards.length === 0) fail("E03", "homepage has no assistant cards");
if (new Set(cards).size !== cards.length) fail("E03", `assistant cards share a destination: ${cards.join(", ")}`);
for (const href of cards) {
  const [path, frag] = href.split("#");
  if (!frag) fail("E03", `card ${href} has no section anchor`);
  else if (!new RegExp(`id="${frag}"`).test(page(path))) fail("E03", `card ${href}: no element with id ${frag}`);
}

// E06: one condition for design.
const wf = page("/workflow/");
if (!/design runs between specify and plan when the feature has a user\s+interface/.test(wf)) fail("E06", "workflow overview does not say design runs when the feature has a user interface");
if (!wf.includes("Runs when the feature has a user interface")) fail("E06", "workflow legend has no entry for design's condition");
if (/[Ff]ive phases run/.test(wf)) fail("E06", "workflow overview still says five phases run for every feature");

// E10: matrices.
const compat = page("/cli/compatibility/");
const matrices = [...compat.matchAll(/<div class="ak-table ak-matrix"([^>]*)>([\s\S]*?)<\/table>/g)];
if (matrices.length === 0) fail("E10", "the compatibility page has no matrix");
for (const [, attrs, body] of matrices) {
  if (!/tabindex="0"/.test(attrs)) fail("E10", "a matrix scroller is not focusable");
  if (!/role="region"/.test(attrs) || !/aria-label="[^"]+"/.test(attrs)) fail("E10", "a matrix scroller has no named region");
  const rows = (body.split("<tbody>")[1] ?? "").match(/<tr>/g)?.length ?? 0;
  const heads = (body.split("<tbody>")[1] ?? "").match(/<th scope="row"/g)?.length ?? 0;
  if (rows === 0 || heads !== rows) fail("E10", `a matrix has ${heads} row headers for ${rows} rows`);
}

// E12: a table of contents only where there are sections.
for (const [url, text] of html) {
  if (!text.includes("<starlight-toc")) continue;
  const main = text.slice(text.indexOf("<main"), text.indexOf("</main>"));
  if (!/<h2[^>]* id="/.test(main)) fail("E12", `${url}: a table of contents with no section to link to`);
}

if (errors.length) {
  for (const e of errors) console.error(e);
  console.error(`\n${errors.length} site check(s) failed.`);
  process.exit(1);
}
console.log(`✓ site checks passed (${html.size} pages)`);
