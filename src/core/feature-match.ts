/** Directory names take precedence. A number is only a shortcut if it names one directory. */
export function matchFeature<T extends { dir: string; ref: string; displayRef?: string }>(arg: string, features: readonly T[]): T | undefined {
  const exact = features.find((feature) => feature.dir === arg);
  if (exact) return exact;
  const numeric = /^\d+$/.test(arg);
  const matches = features.filter((feature) => feature.displayRef === arg || (numeric ? Number(feature.ref) === Number(arg) : feature.ref === arg));
  if (matches.length > 1) {
    const choices = matches.map((f) => f.dir).sort().join(", ");
    throw new Error(`Ambiguous feature '${arg}'. Use the full directory name (${choices}).`);
  }
  return matches[0];
}
