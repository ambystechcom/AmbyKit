/** Zero-based lines inside Markdown code fences, including the opening and closing lines. */
export function fencedLines(lines: readonly string[]): Set<number> {
  return scanFences(lines).fenced;
}

export function scanFences(lines: readonly string[]): { fenced: Set<number>; unclosed: boolean } {
  const set = new Set<number>();
  let open: string | undefined;
  lines.forEach((line, i) => {
    const fence = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (open) {
      set.add(i);
      if (fence && fence[0] === open[0] && fence.length >= open.length && line.trim() === fence) open = undefined;
    } else if (fence) {
      open = fence;
      set.add(i);
    }
  });
  return { fenced: set, unclosed: open !== undefined };
}

/** Only a whole metadata bullet is editable. Other mentions of a status are author text. */
export const STATUS_BULLET = /^\s*[-*]\s+\*\*status:\*\*\s*([a-z-]+)\s*$/i;
