/**
 * Sätteri HAST plugin: wrap every Markdown <table> in <div class="ak-table"> (spec 041, ui.md US-1).
 *
 * The canvas draws every table at the full column width. Starlight makes tables `display: block` so
 * wide ones scroll, but that shrinks the rows of a narrow table to their content, leaving them short
 * of the column. The wrapper takes over the frame (border, radius) and the horizontal scroll, so the
 * table can stay `display: table; width: 100%`: narrow tables fill the column, wide ones scroll.
 */
/** Columns from which a table is a matrix: its first column names each row, and it is wider than the column. */
export const MATRIX_COLUMNS = 5;

const elements = (node) => (node.children ?? []).filter((c) => c.type === "element");
const rowsOf = (table, section) => elements(table).filter((c) => c.tagName === section).flatMap((s) => elements(s).filter((r) => r.tagName === "tr"));

/**
 * A matrix (audit E10): the first cell of each body row becomes a row header (`<th scope="row">`), so assistive technology
 * announces it with every cell, and the wrapper is marked so CSS can keep that column in view while the rest scrolls. The
 * wrapper is focusable so the keyboard can scroll it.
 */
export function markMatrix(table, ctx) {
  const head = rowsOf(table, "thead")[0];
  if (!head || elements(head).length < MATRIX_COLUMNS) return false;
  // Sätteri nodes are read-only: changes go through the context.
  for (const row of rowsOf(table, "tbody")) {
    const first = elements(row)[0];
    if (first?.tagName === "td") {
      const copy = (n) => JSON.parse(JSON.stringify(n));
      ctx.replaceNode(first, {
        type: "element",
        tagName: "th",
        properties: { ...copy(first.properties ?? {}), scope: "row" },
        children: (first.children ?? []).map(copy),
      });
    }
  }
  const corner = elements(head)[0];
  if (corner?.tagName === "th") ctx.setProperty(corner, "scope", "col");
  return true;
}

/** The text of the nearest heading before the table, to name the scroll region; falls back to a generic name. */
function regionName(node, ctx) {
  const parent = ctx.parent(node);
  const at = ctx.indexOf(node);
  const siblings = parent?.children ?? [];
  for (let i = (at ?? 0) - 1; i >= 0; i--) {
    const s = siblings[i];
    if (s?.type === "element" && /^h[1-6]$/.test(s.tagName)) return `${ctx.textContent(s).trim()}: table, scrolls sideways`;
  }
  return "Table, scrolls sideways";
}

export const tableWrap = {
  name: "ambykit-table-wrap",
  element: {
    filter: ["table"],
    visit(node, ctx) {
      const matrix = markMatrix(node, ctx);
      ctx.wrapNode(node, {
        type: "element",
        tagName: "div",
        properties: matrix
          ? { className: ["ak-table", "ak-matrix"], tabIndex: 0, role: "region", ariaLabel: regionName(node, ctx) }
          : { className: ["ak-table"] },
        children: [],
      });
    },
  },
};
