/**
 * Mermaid theme for the navy diagram canvas (spec 041 US-4; canvas "diagram-frame"). The canvas is
 * navy in both light and dark, so the diagram palette is the same in both; values are still read
 * from the CSS tokens at render time so tokens.css stays the single source.
 */

/** Live value of a CSS custom property on <html>. */
function tokens(): (name: string) => string {
  const css = getComputedStyle(document.documentElement);
  return (name: string): string => css.getPropertyValue(name).trim();
}

/**
 * Per-node-kind styling, injected into each rendered SVG (classDef values in the diagram source are
 * static text; these follow the tokens). Kinds come from the diagram source's `class` lines:
 *   spine — the phases every feature runs: solid "core" fill (white text ≥ 4.5:1);
 *   gov   — the constitution, written once: solid "once" fill;
 *   opt   — as-needed phases: outline only, dashed, echoing the dotted edges that reach them.
 */
export function mermaidThemeCSS(): string {
  const v = tokens();
  const shape = "rect, path, polygon, circle, ellipse";
  return [
    `.node.spine :is(${shape}) { fill: ${v("--ak-node-core-solid")}; stroke: transparent; }`,
    `.node.gov :is(${shape}) { fill: ${v("--ak-node-once-solid")}; stroke: transparent; }`,
    `.node.opt :is(${shape}) { fill: rgba(255,255,255,0.04); stroke: rgba(173,184,224,0.7); stroke-dasharray: 5 4; }`,
    `.node :is(.nodeLabel, .label, text, span, p) { color: #ffffff; fill: #ffffff; font-weight: 600; }`,
    `.edgeLabel, .edgeLabel p, .edgeLabel span { color: rgba(255,255,255,0.85); }`,
    `.cluster-label :is(.nodeLabel, span, p, text) { color: rgba(255,255,255,0.7); fill: rgba(255,255,255,0.7); letter-spacing: 0.12em; text-transform: uppercase; font-size: 12px; font-weight: 800; }`,
  ].join("\n");
}

export function mermaidThemeVariables(): Record<string, string> {
  const v = tokens();
  const canvas = v("--ak-diagram-canvas") || "#0e152d";
  return {
    darkMode: "true",
    // nodes (fallback for nodes without a kind class)
    primaryColor: "#1b2546",
    primaryBorderColor: "rgba(173,184,224,0.5)",
    primaryTextColor: "#ffffff",
    // edges + labels; edge labels sit on the canvas
    lineColor: v("--ak-diagram-edge") || "rgba(173,184,224,0.6)",
    edgeLabelBackground: canvas,
    textColor: "#ffffff",
    // clusters
    clusterBkg: "rgba(255,255,255,0.04)",
    clusterBorder: "rgba(173,184,224,0.25)",
    fontFamily: v("--ak-font-sans") || "Inter, system-ui, sans-serif",
    fontSize: "16px",
    background: canvas,
  };
}
