// Node 22 provides JSON.parse source text and JSON.rawJSON, ahead of the project's ES2022 type library.
const json = JSON as JSON & { rawJSON(source: string): object };

class NumericToken {
  constructor(readonly source: string) {}
}

/**
 * Write the patched value using the original numeric tokens at untouched keys and array indices.
 * Even a number that parsed to Infinity or rounded to the nearest safe integer keeps its exact spelling.
 */
export function stringifyUpdate(source: string | null, next: unknown, space: string | number): string {
  if (source === null) return JSON.stringify(next, null, space);
  const original: unknown = JSON.parse(source, (_key: string, value: unknown, context?: { source?: string }) => {
    if (typeof value !== "number") return value;
    if (context?.source === undefined) throw new Error("Cannot safely preserve JSON numbers on this runtime");
    return new NumericToken(context.source);
  });
  function preserve(value: unknown, old: unknown): unknown {
    if (old instanceof NumericToken && Object.is(value, Number(old.source))) return json.rawJSON(old.source);
    if (!value || typeof value !== "object" || !old || typeof old !== "object") return value;
    if (Array.isArray(value)) return Array.isArray(old) ? value.map((v, i) => preserve(v, old[i])) : value;
    const previous = old as Record<string, unknown>;
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, preserve(v, previous[key])]));
  }
  return JSON.stringify(preserve(next, original), null, space);
}
