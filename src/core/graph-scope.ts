import { matchFeature } from "./feature-match.js";
import { featureRefOf } from "./dashboard.js";
import type { DependencyGraph } from "./graph-types.js";

/**
 * FR-009: narrow a graph to one feature and its direct neighbours, in both directions (features it
 * depends on and features that depend on it). `ref` matches the feature directory, its number or its
 * display ref. Returns null when no feature matches. Pure; the input is not changed.
 */
export function scopeToFeature(graph: DependencyGraph, ref: string): DependencyGraph | null {
  const features = new Map<string, { dir: string; ref: string; displayRef?: string }>();
  const include = (dir: string, displayRef?: string): void => {
    if (!features.has(dir)) features.set(dir, { dir, ref: featureRefOf(dir), displayRef });
  };
  for (const node of graph.nodes) include(node.feature, node.ref);
  // Features without stories can still declare dependencies.
  for (const edge of graph.featureEdges) {
    include(edge.from);
    include(edge.to);
  }
  for (const b of graph.broken) if (b.scope === "feature") include(b.from);
  const focus = matchFeature(ref, [...features.values()]);
  if (!focus) return null;

  const keep = new Set([focus.dir]);
  for (const e of graph.featureEdges) {
    if (focus.dir === e.from) keep.add(e.to);
    if (focus.dir === e.to) keep.add(e.from);
  }

  const nodes = graph.nodes.filter((n) => keep.has(n.feature));
  const kept = new Set(nodes.map((n) => n.key));
  return {
    nodes,
    edges: graph.edges.filter((e) => kept.has(e.from) && kept.has(e.to)),
    featureEdges: graph.featureEdges.filter((e) => keep.has(e.from) && keep.has(e.to)),
    broken: graph.broken.filter((b) => b.scope === "feature" ? keep.has(b.from) : kept.has(b.from)),
    cycles: graph.cycles.filter((c) => c.stories.every((s) => kept.has(s))),
  };
}
