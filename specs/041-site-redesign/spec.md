---
format: 2
feature: 041-site-redesign
title: Docs site redesign on the Ambystech Design System
branch: 041-site-redesign
status: in-progress
created: 2026-12-04
stories:
  - id: US-1
    priority: P1
    status: in-progress
  - id: US-2
    priority: P1
    status: todo
    depends-on: [US-1]
  - id: US-3
    priority: P1
    status: todo
    depends-on: [US-1]
  - id: US-4
    priority: P2
    status: todo
    depends-on: [US-1]
  - id: US-5
    priority: P2
    status: todo
    depends-on: [US-3]
---

# Spec — Docs site redesign on the Ambystech Design System

> WHAT and WHY only. No technology decisions (those belong in `plan.md`).
> Flag unknowns inline as `[NEEDS CLARIFICATION: …]` — never guess.

The docs site at ambykit.ambystech.io (feature 007) uses its own dark-first "Deep" palette. The
rest of Ambystech's web presence now follows the **Ambystech Design System**: navy ink on white,
fuchsia accent, Inter. The redesign is drawn in the Ambystech Canvas, page
"22 — AmbyKit · ambykit.ambystech.io", and this feature brings the site in line with it. URLs,
content and the docs-sync facts (feature 007, FR-014) stay the same. Only the look changes.

This feature supersedes 007's **visual** requirements (US-4 brand, its `design-tokens.json`) and
leaves 007's structure, content and sync contract in force.

## User scenarios & testing

### US-1 — The site wears the Ambystech Design System
A reader recognizes the site as part of Ambystech: the same palette, type and surfaces as the
other Ambystech sites, in light and dark.

- **Given** any page, **when** it loads in light mode, **then** surfaces, text, links and accents
  use the Design System palette and the Inter type scale from `design-tokens.json`.
- **Given** any page, **when** the reader switches to dark mode, **then** the dark palette applies
  and every text/background pair keeps WCAG AA contrast.

### US-2 — Header and navigation match the design
- **Given** any page, **then** the header shows the AmbyKit mark plus wordmark, a pill search
  field with its keyboard hint, a labelled GitHub link and a three-way theme control
  (light / dark / auto).
- **Given** a workflow phase page, **then** its sidebar entry carries the phase number and the
  page title shows a "Phase NN" label.
- **Given** a phone-width screen, **then** the menu, search and theme controls stay reachable
  with 44 px targets.

### US-3 — The home page tells the AmbyKit story in the new layout
- **Given** the home page, **then** it shows a hero (name, tagline, two actions, mascot), three
  principle cards, the two install steps with copyable commands, and the supported assistants.

### US-4 — Diagrams match the design
- **Given** the workflow or architecture page, **then** the diagram sits in the navy diagram
  frame of the Design System, with node colors by role, a zoom control and a legend; the
  text summary remains for no-JS readers.

### US-5 — Supported assistants show their logos
- **Given** the "Works with your assistant" list, **then** each assistant shows a monochrome logo
  next to its name and a one-line description of what AmbyKit emits for it, and links to the
  compatibility page.

## Requirements (EARS)

- **FR-001** The site shall take every color, font and radius from `design-tokens.json` in this folder. (US-1)
- **FR-002** The default theme shall be light; a reader's choice (light, dark or auto, where auto follows the system setting) shall persist across visits. (US-1, US-2)
- **FR-003** Every text/background pair shall meet WCAG AA (4.5:1 body, 3:1 for text ≥ 24 px) in both themes. (US-1)
- **FR-004** The header shall show the mark and wordmark, search, a labelled GitHub link and a light/dark/auto control. (US-2)
- **FR-005** When a page is a workflow phase, the sidebar and the page title shall show its phase number. (US-2)
- **FR-006** The home page shall present hero, principles, install steps and supported assistants, in that order. (US-3)
- **FR-007** Diagrams shall render in the diagram frame with a zoom control and keep their text summary. (US-4)
- **FR-008** Each supported assistant shall show a monochrome logo, its name and a description. (US-5)
- **FR-009** The footer shall keep the "Made with ♥ in Ambystech" credit and the copyright line. (US-1)
- **FR-010** The redesign shall not change any URL or any fact checked by `scripts/check-docs-sync.mjs`. (all)

## Success criteria

- **SC-001** `node scripts/check-docs-sync.mjs` passes unchanged.
- **SC-002** Each page drawn in the canvas matches its artboard at 1440, ~1000 and 390 px in both themes.
- **SC-003** No AA contrast failures on the home, getting-started, specify, CLI and compatibility pages, in either theme.

## Edge cases

- The live site has more pages than the canvas (decide, run): they take the same templates.
- Readers with JavaScript off see the diagram summary and the stock theme behavior.

## Assumptions

- The canvas page is the binding UI source; content stays the live content, not the canvas's condensed copy.
- Brand logos are used only to identify the tools AmbyKit supports.
