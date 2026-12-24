// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import tailwindcss from "@tailwindcss/vite";
import { satteri } from "@astrojs/markdown-satteri";
import { tableWrap } from "./src/plugins/table-wrap.mjs";

// GitHub Pages project site → served under /AmbyKit/. Override AMBYKIT_BASE for a custom domain ('/').
//const base = process.env.AMBYKIT_BASE ?? "/AmbyKit";
const base = "/";

// https://astro.build/config
// Canonical host — the CNAME in site/public points ambykit.ambystech.io at this project's Pages
// site. This drives canonical links, the sitemap, and the absolute og:image URL below.
const site = "https://ambykit.ambystech.io";

export default defineConfig({
  site,
  base,
  vite: { plugins: [tailwindcss()] },
  // Astro 7 default Markdown processor, plus a wrapper around tables so they span the column (spec 041).
  // Starlight adds its own Sätteri plugins to this processor.
  markdown: { processor: satteri({ hastPlugins: [tableWrap] }) },
  integrations: [
    starlight({
      title: "AmbyKit",
      description: "Spec-Driven Development for AI coding assistants.",
      favicon: "/favicon.svg",
      // Social preview card. Starlight emits title/description/canonical itself; these add the
      // image and card type so shared links render as more than a bare text row.
      head: [
        { tag: "meta", attrs: { property: "og:image", content: `${site}/og.png` } },
        { tag: "meta", attrs: { property: "og:image:width", content: "1200" } },
        { tag: "meta", attrs: { property: "og:image:height", content: "630" } },
        {
          tag: "meta",
          attrs: { property: "og:image:alt", content: "AmbyKit — spec your UI, not just your specs." },
        },
        { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" } },
        { tag: "meta", attrs: { name: "twitter:image", content: `${site}/og.png` } },
      ],
      // Header mark + wordmark come from the SiteTitle override (spec 041), not the logo option.
      components: {
        Footer: "./src/components/Footer.astro",
        PageTitle: "./src/components/PageTitle.astro",
        SiteTitle: "./src/components/SiteTitle.astro",
        SocialIcons: "./src/components/SocialIcons.astro",
        ThemeProvider: "./src/components/ThemeProvider.astro",
        ThemeSelect: "./src/components/ThemeSelect.astro",
      },
      // Code frames themed from the Ambystech tokens (spec 041; canvas KitComponents "Expressive Code").
      expressiveCode: {
        themes: ["github-dark-default", "github-light-default"],
        useStarlightUiThemeColors: false,
        styleOverrides: {
          borderRadius: "12px",
          borderColor: "var(--ak-code-border)",
          codeBackground: "var(--ak-code-bg)",
          codeForeground: "var(--ak-code-fg)",
          codeFontFamily: "var(--ak-font-mono)",
          codeFontSize: "0.84375rem",
          codeLineHeight: "1.7",
          uiFontFamily: "var(--ak-font-sans)",
          focusBorder: "var(--ak-focus-ring)",
          scrollbarThumbColor: "var(--ak-gray-5)",
          frames: {
            shadowColor: "transparent",
            frameBoxShadowCssValue: "none",
            editorBackground: "var(--ak-code-bg)",
            editorTabBarBackground: "var(--ak-code-head)",
            editorTabBarBorderBottomColor: "var(--ak-code-border)",
            editorActiveTabBackground: "var(--ak-code-bg)",
            editorActiveTabForeground: "var(--ak-gray-2)",
            editorActiveTabIndicatorTopColor: "var(--ak-accent)",
            editorActiveTabIndicatorBottomColor: "transparent",
            editorActiveTabBorderColor: "var(--ak-code-border)",
            terminalBackground: "var(--ak-code-bg)",
            terminalTitlebarBackground: "var(--ak-code-head)",
            terminalTitlebarForeground: "var(--ak-gray-3)",
            terminalTitlebarBorderBottomColor: "var(--ak-code-border)",
            terminalTitlebarDotsForeground: "var(--ak-gray-5)",
            terminalTitlebarDotsOpacity: "1",
            inlineButtonForeground: "var(--ak-gray-3)",
            inlineButtonBorder: "var(--ak-code-border)",
            tooltipSuccessBackground: "var(--ak-accent)",
          },
          textMarkers: {
            insBackground: "var(--ak-ins)",
            delBackground: "var(--ak-del)",
            markBackground: "var(--ak-accent-low)",
          },
        },
      },
      customCss: [
        "./src/styles/global.css",
        "./src/styles/tokens.css",
        "./src/styles/theme.css",
        "./src/styles/brand.css",
      ],
      social: [
        { icon: "github", label: "GitHub", href: "https://github.com/ambystechcom/AmbyKit" },
      ],
      sidebar: [
        { label: "Start", items: [{ autogenerate: { directory: "start" } }] },
        { label: "Workflow", items: [{ autogenerate: { directory: "workflow" } }] },
        { label: "Concepts", items: [{ autogenerate: { directory: "concepts" } }] },
        { label: "CLI", items: [{ autogenerate: { directory: "cli" } }] },
        { label: "Dashboard", items: [{ autogenerate: { directory: "dashboard" } }] },
        { label: "Plugins", items: [{ autogenerate: { directory: "plugins" } }] },
      ],
    }),
  ],
});
