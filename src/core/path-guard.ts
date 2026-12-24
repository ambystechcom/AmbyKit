import { lstatSync, realpathSync } from "node:fs";
import { isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import type { FileScope } from "./types.js";

/** A file must be relative to its scope. Interpret both separators even on a different host. */
export function escapesProject(path: string): boolean {
  if (typeof path !== "string" || !path || path.includes("\0")) return true;
  const p = path.replaceAll("\\", "/");
  if (p.startsWith("/") || /^[A-Za-z]:/.test(p) || p.split("/").includes("..") || posix.normalize(p) === ".") return true;
  // On Windows a trailing dot or space can collapse a component, and a colon can select an alternate stream.
  return process.platform === "win32" && p.split("/").some((part) => part !== "." && /[. ]$|:/.test(part));
}

export function validScope(scope: unknown): scope is FileScope {
  return scope === "project" || scope === "user";
}

/** Destination identity for collision checks. The scope selects an independent base directory. */
export function destinationKey(scope: FileScope, path: string): string {
  const canonical = posix.normalize(path.replaceAll("\\", "/")).replace(/\/$/, "");
  return scope + ":" + (process.platform === "win32" ? canonical.toLowerCase() : canonical);
}

/**
 * Validate both the lexical path and existing components, including the leaf and dangling links.
 * Call again immediately before each file operation. The caller supplies the authorized scope root.
 */
export function safeDestination(root: string, path: string): string {
  if (escapesProject(path)) throw new Error(`Path outside the destination root: ${path}`);
  const base = resolve(root);
  const parts = path.replaceAll("\\", "/").split("/").filter((part) => part !== "" && part !== ".");
  if (!parts.length) throw new Error("An output path must name a file");
  const target = join(base, ...parts);
  const lexical = relative(base, target);
  if (!lexical || isAbsolute(lexical) || lexical === ".." || lexical.startsWith(".." + sep)) {
    throw new Error(`Path outside the destination root: ${path}`);
  }
  if (!lstatSync(base, { throwIfNoEntry: false })) return target;
  const realBase = realpathSync.native(base);
  let current = base;
  for (const part of parts) {
    current = join(current, part);
    const stat = lstatSync(current, { throwIfNoEntry: false });
    if (!stat) break;
    if (stat.isSymbolicLink()) throw new Error(`Refusing output through a symbolic link or junction: ${current}`);
    // A second name for a regular file can alias another output or a file outside the approved root.
    if (stat.isFile() && stat.nlink > 1) throw new Error(`Refusing output through a hard link: ${current}`);
    const rel = relative(realBase, realpathSync.native(current));
    if (isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep)) {
      throw new Error(`Path outside the destination root: ${current}`);
    }
  }
  return target;
}
