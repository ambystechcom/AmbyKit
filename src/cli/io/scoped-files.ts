import { randomUUID } from "node:crypto";
import {
  closeSync, constants, fchmodSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync,
  renameSync, unlinkSync, writeFileSync, type Stats,
} from "node:fs";
import { dirname, join } from "node:path";
import { safeDestination } from "../../core/path-guard.js";

function regularFile(path: string): Stats | undefined {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error(`Expected an unlinked regular file: ${path}`);
  return stat;
}

function sameFile(a: Stats | undefined, b: Stats | undefined): boolean {
  return a?.dev === b?.dev && a?.ino === b?.ino;
}

/** Validate before opening and check the actual handle before reading, including on hosts without O_NOFOLLOW. */
export function readScopedFile(root: string, path: string): Buffer {
  const before = regularFile(safeDestination(root, path));
  if (!before) throw new Error(`File no longer exists: ${path}`);
  const fd = openSync(safeDestination(root, path), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.nlink !== 1 || !sameFile(before, opened)) throw new Error(`File changed while opening: ${path}`);
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Stage bytes in an exclusive sibling. Revalidate both names before publishing or cleaning up. */
export function replaceScopedFile(root: string, path: string, data: string | Buffer, privateFile = false): void {
  mkdirSync(dirname(safeDestination(root, path)), { recursive: true });
  const before = regularFile(safeDestination(root, path));
  const tmp = join(dirname(path.replaceAll("\\", "/")), `.ambykit-${randomUUID()}.tmp`);
  const fd = openSync(safeDestination(root, tmp), "wx", 0o600);
  let staged: Stats | undefined;
  let published = false;
  try {
    try {
      staged = fstatSync(fd);
      if (!staged.isFile() || staged.nlink !== 1) throw new Error(`Invalid staging file for ${path}`);
      writeFileSync(fd, data);
      if (process.platform !== "win32") {
        const mode = before ? before.mode & 0o777 : privateFile ? 0o600 : 0o666 & ~process.umask();
        fchmodSync(fd, mode);
      }
    } finally {
      closeSync(fd);
    }
    const from = safeDestination(root, tmp);
    const to = safeDestination(root, path);
    if (!sameFile(staged, regularFile(from)) || !sameFile(before, regularFile(to))) {
      throw new Error(`File changed during replacement: ${path}. Try again.`);
    }
    renameSync(from, to);
    published = true;
  } finally {
    if (!published && staged) {
      const from = safeDestination(root, tmp);
      if (sameFile(staged, regularFile(from))) unlinkSync(from);
    }
  }
}
