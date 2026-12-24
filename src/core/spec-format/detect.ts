import { scanBlocks } from "./blocks.js";
import { readFrontmatter } from "./frontmatter.js";
import type { Format } from "./model.js";

export interface Detected {
  format: Format;
  /** `format: 2` is written in the frontmatter. A v2 file without it is read as v2 and warned about (030:FR-019). */
  marker: boolean;
}

const hasMarker = (fm: ReturnType<typeof readFrontmatter>): boolean =>
  fm.data["format"] === 2 || fm.data["format"] === "2" || /^format\s*:\s*["']?2["']?[ \t]*(?:#.*)?$/m.test(fm.raw);

/**
 * A spec.md is v2 iff its frontmatter says `format: 2`. Story data without the marker, or frontmatter whose YAML is
 * broken but still declares `stories:`, is v2 intent: it is read as v2 so its errors surface instead of silently
 * falling back to 1.x (026:F-7).
 */
export function detectSpecFormat(text: string, fm = readFrontmatter(text, "spec.md", [])): Detected {
  if (hasMarker(fm)) return { format: 2, marker: true };
  const stories = "stories" in fm.data || /^stories\s*:/m.test(fm.raw);
  return { format: stories ? 2 : 1, marker: false };
}

/** A tasks.md is v2 iff `format: 2` is in its frontmatter or it has at least one of our yaml fences. Per file, never per project. */
export function detectTasksFormat(text: string, fm = readFrontmatter(text, "tasks.md", [])): Detected {
  if (hasMarker(fm)) return { format: 2, marker: true };
  const ours = scanBlocks(text).blocks.some((b) => b.ours);
  return { format: ours ? 2 : 1, marker: false };
}
