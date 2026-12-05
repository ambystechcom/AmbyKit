---
feature: 041-site-redesign
signed_off: false
---

# UI Design — Docs site redesign

> Binding UI source: **Ambystech Canvas → "22 — AmbyKit · ambykit.ambystech.io"**
> (https://claude.ai/artifact/Y1CEtQbJmRvcZiFESZbJxK#page-ambykit). Artboards are cited by file name below;
> this file records only what the artboards do not say, plus the decisions taken on them.
> Tokens live in `design-tokens.json` (same folder); cited by name, never raw values.

## Artboards → pages

| Artboard | Page / state |
|---|---|
| `AmbyKitHome` (+ `…Dark`, `…Mobile`) | `/` splash, light / dark / 390 px |
| `AmbyKitDocs` page=getting-started | `/start/getting-started/` |
| `KitDocWorkflow` | `/workflow/` |
| `KitDocSpecify` (+ dark) | `/workflow/<phase>/`, the phase template for all 15 phase pages |
| `KitDocArchitecture` | `/concepts/architecture/` |
| `KitDocCli` | `/cli/` |
| `KitDocCompat` (+ dark) | `/cli/compatibility/` |
| `KitDocMobile`, `KitDocMobileMenu` | 390 px docs page, menu open |
| `KitComponents` (+ dark) | Starlight built-ins as themed: tokens, header controls, asides, badges, buttons, cards, steps, tabs, code frames, file tree, table, details, kbd, overrides |

## US-1 — Brand layer
Starlight `--sl-color-*` map one-to-one onto `semantic.color.*` (`accent-low/accent/accent-high`,
`white`, `gray-1…7`, `bg`). Type: `primitive.font.*`. Asides: `semantic.aside.<kind>` = [fill, border, title],
4 px start border, radius 0 12 12 0. Code: `semantic.color.code-*`, radius 12, terminal dots.

## US-2 — Header & navigation
`[mark] AmbyKit · (Search … Ctrl K) · [GitHub] · (☀ ☾ ▭)`. 64 px tall. Theme control = radiogroup of
three 34 px buttons in a pill track, the checked one on `component.theme-thumb`. Below 50rem the search
collapses to an icon and a 44 px round menu button appears. Sidebar: current page on `accent-low` with
`accent` text; workflow items carry their phase number as an outline badge. Phase pages: a "PHASE NN"
pill (`accent-low` / `accent-border` / `accent`) above the H1.

## US-3 — Home
Hero on `hero-wash-*`: gradient-text title (`gradient.title`), tagline, primary + secondary pill actions,
mascot right (stacks above the text below 900 px). Then intro → 3 cards with gradient icon discs
(`tile-*`) → "Getting started" steps with terminal frames → "Works with your assistant" (US-5) → footer.

## US-4 — Diagrams
Diagram in `component.diagram-frame`, zoom bar top-right (− / % / +), legend under the nodes
(solid = always runs, dashed = when needed). Node fills by role: spine phases `node-core`,
constitution `node-once`, optional phases outline. The text summary stays as the caption / fallback.

## US-5 — Tool cards
Card: `component.tool-tile` (44 px, radius 12) with a monochrome mark in currentColor → name (17/700) and
description (14, `gray-3`) → `component.arrow-bubble`. Hover: card border and tile turn `accent`, card on
`accent-low`. Two columns ≥ 720 px, one below. Marks: Simple Icons glyphs (CC0) for Claude Code, GitHub
Copilot, Cursor and OpenCode, served as an icon font; Lobe Icons mono SVG (MIT) for Antigravity and Codex.

## Decisions
- Default theme is **light** (user decision 2026-12-05, superseding auto). A reader's dark or auto choice is saved and wins; auto follows the OS.
- Footer keeps **"Made with ♥ in Ambystech"** + © (the canvas wording "Made within" is not adopted), restyled
  as the canvas credit row with the Open source and Talks links.
- Content is the live content; the canvas copy is condensed and its sidebar predates decide and run.
