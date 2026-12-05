# AmbyKit documentation site

The user-facing docs for AmbyKit — an [Astro Starlight](https://starlight.astro.build/) site,
themed on the Ambystech Design System (`specs/041-site-redesign/`), with Mermaid diagrams. Standalone package (its own
deps); it is **not** part of the `@ambystech/ambykit` CLI package.

> `docs/` (repo root) is separate — it is contributor / AI-agent guidance for working *on* AmbyKit.
> This `site/` is the product documentation for *users*.

## Develop

```bash
cd site
npm install
npm run dev          # local dev server
npm run build        # static build → site/dist
npm run preview      # preview the production build
npm run icons        # rebuild the tool-icon font (see below)
```

## Theme

The look is a Starlight theme, not a rebuild. Tokens live in `src/styles/tokens.css` (from
`specs/041-site-redesign/design-tokens.json`) and map onto Starlight's `--sl-*` variables in
`theme.css`. `brand.css` restyles the built-in components, and `astro.config.mjs` overrides
`SiteTitle`, `ThemeSelect`, `SocialIcons`, `PageTitle` and `Footer`. The design source is the
Ambystech Canvas, page "22 — AmbyKit · ambykit.ambystech.io".

### Tool icons

The "Works with your assistant" marks are a subset icon font built from
[Simple Icons](https://simpleicons.org/) (CC0). `npm run icons` reads the glyphs from the pinned
`simple-icons-font` and writes `src/assets/fonts/tool-icons.woff2` and `src/styles/tool-icons.css`.
Both are committed; re-run the script after bumping the package. Antigravity and Codex are not in
Simple Icons, so they are inline SVG from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT).
All product names and logos are trademarks of their owners, used only to identify the tools
AmbyKit supports.

The home page's feature-card icons (`compass`, `laptop`, `network` in `src/components/FeatureCards.astro`)
are inline SVG from [Font Awesome 6 Free](https://fontawesome.com/) solid, licensed
[CC BY 4.0](https://fontawesome.com/license/free), matching the canvas design.

## Keeping docs in sync

Workflow/command **facts** on the site are checked against the source of truth
(`src/prompts` + the CLI/emitter registries) by the repo-root script:

```bash
node scripts/check-docs-sync.mjs
```

CI runs this before every build (`.github/workflows/site.yml`), so drift blocks the GitHub Pages
deploy. See `specs/007-documentation-site/contracts/docs-sync.md` for the checked invariants.

## Deploy

Pushing to `main` (touching `site/**` or `src/prompts/**`) builds and publishes to the repository's
GitHub Pages via `.github/workflows/site.yml`. The site is served under `/AmbyKit/`
(`base` in `astro.config.mjs`; override with `AMBYKIT_BASE` for a custom domain).
