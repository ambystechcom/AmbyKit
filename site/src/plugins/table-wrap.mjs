/**
 * Sätteri HAST plugin: wrap every Markdown <table> in <div class="ak-table"> (spec 041, ui.md US-1).
 *
 * The canvas draws every table at the full column width. Starlight makes tables `display: block` so
 * wide ones scroll, but that shrinks the rows of a narrow table to their content, leaving them short
 * of the column. The wrapper takes over the frame (border, radius) and the horizontal scroll, so the
 * table can stay `display: table; width: 100%`: narrow tables fill the column, wide ones scroll.
 */
export const tableWrap = {
  name: "ambykit-table-wrap",
  element: {
    filter: ["table"],
    visit(node, ctx) {
      ctx.wrapNode(node, {
        type: "element",
        tagName: "div",
        properties: { className: ["ak-table"] },
        children: [],
      });
    },
  },
};
