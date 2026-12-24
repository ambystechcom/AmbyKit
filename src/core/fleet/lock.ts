import { randomUUID } from "node:crypto";
import { closeSync, existsSync, linkSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Lockfiles and atomic writes (feature 025, data-model "Locks"). `.amby/locks/<name>.lock` is created
 * exclusively with the owner's pid and time; reclaim only an old lock with no live owner. Callers
 * retry briefly and then get a warning: a lock never hangs the agent (FR-012).
 */

export const LOCK_DIR = join(".amby", "locks");
export const STALE_LOCK_MS = 30_000;
const RETRY_MS = 15;
const WAIT_MS = 2_000;

export type Locked<T> = { ok: true; value: T } | { ok: false; warning: string };

function sleep(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** File-name-safe lock name for an arbitrary path or id. */
export function lockName(raw: string): string {
  return raw.replace(/[^a-z0-9._-]+/gi, "_").slice(-120) || "lock";
}

/** Run `fn` while holding `<root>/.amby/locks/<name>.lock`. */
export function withLock<T>(root: string, name: string, fn: () => T, opts: { waitMs?: number; staleMs?: number } = {}): Locked<T> {
  const dir = join(root, LOCK_DIR);
  mkdirSync(dir, { recursive: true });
  const ignore = join(dir, ".gitignore");
  if (!existsSync(ignore)) {
    try {
      writeFileSync(ignore, "# AmbyKit lock files (local only)\n*\n", "utf8");
    } catch {
      /* another writer won the race */
    }
  }
  const path = join(dir, `${lockName(name)}.lock`);
  const deadline = Date.now() + (opts.waitMs ?? WAIT_MS);
  const staleMs = opts.staleMs ?? STALE_LOCK_MS;
  const token = randomUUID();
  const owner = JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token });
  // Publish a complete record atomically. An interrupted acquisition cannot leave an empty live lock.
  const pending = `${path}.${token}`;
  try {
    writeFileSync(pending, owner, { flag: "wx" });
    try {
      for (;;) {
        try {
          linkSync(pending, path);
          break;
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
          if (reclaim(path, staleMs, pending)) continue;
          if (Date.now() >= deadline) return { ok: false, warning: `${name} is busy (locked by another writer); try again` };
          sleep(RETRY_MS);
        }
      }
    } finally {
      rmSync(pending, { force: true });
    }
  } catch (err) {
    return { ok: false, warning: `could not lock ${name}: ${(err as Error).message}` };
  }
  try {
    return { ok: true, value: fn() };
  } finally {
    if (snapshot(path) === owner) rmSync(path, { force: true });
  }
}

function snapshot(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

function isStale(path: string, text: string, staleMs: number): boolean {
  try {
    const body = JSON.parse(text) as { at?: string; pid?: number };
    if (body.pid && Number.isSafeInteger(body.pid) && body.pid > 0) {
      try {
        process.kill(body.pid, 0); // liveness probe only
        return false;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ESRCH") return false;
      }
    }
    const at = body.at ? Date.parse(body.at) : NaN;
    if (!Number.isNaN(at)) return Date.now() - at > staleMs;
  } catch {
    // An incomplete legacy lock has only its filesystem timestamp.
  }
  try {
    return Date.now() - statSync(path).mtimeMs > staleMs;
  } catch {
    return false;
  }
}

/** Serialize competing reclaimers, then recheck ownership before removing the abandoned record. */
function reclaim(path: string, staleMs: number, pending: string): boolean {
  const observed = snapshot(path);
  if (observed === undefined || !isStale(path, observed, staleMs)) return false;
  const guard = path + ".recover";
  try {
    linkSync(pending, guard);
  } catch (err) {
    // A reclaimer can itself be interrupted. Use the same liveness rule for its guard.
    return (err as NodeJS.ErrnoException).code === "EEXIST" && reclaim(guard, staleMs, pending);
  }
  try {
    if (snapshot(path) !== observed || !isStale(path, observed, staleMs)) return false;
    rmSync(path, { force: true });
    return true;
  } finally {
    rmSync(guard, { force: true });
  }
}

export interface AtomicOptions {
  /** Omitted for unconditional writes. Null means the destination must still be absent. */
  expected?: string | null;
  lock?: { root: string; name: string };
  write?: (file: string, text: string) => void;
  rename?: (from: string, to: string) => void;
}

/** Stage a private sibling first, then compare and replace while holding the shared writer lock. */
export function writeFileAtomic(path: string, data: string, opts: AtomicOptions = {}): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${randomUUID()}.tmp`;
  const fd = openSync(tmp, "wx", existsSync(path) ? statSync(path).mode & 0o777 : 0o666);
  const commit = () => {
    for (let attempt = 0; ; attempt++) {
      if (opts.expected !== undefined && (existsSync(path) ? readFileSync(path, "utf8") : null) !== opts.expected) {
        throw new Error(`${path} changed after it was read; try again`);
      }
      try {
        (opts.rename ?? renameSync)(tmp, path);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (attempt >= 5 || !["EPERM", "EBUSY", "EACCES"].includes(code ?? "")) throw err;
        sleep(10 * (attempt + 1)); // Windows: a reader may briefly hold the target
      }
    }
  };
  try {
    try {
      if (!opts.write) writeFileSync(fd, data, "utf8");
    } finally {
      closeSync(fd);
    }
    opts.write?.(tmp, data);
    if (opts.lock) {
      const held = withLock(opts.lock.root, opts.lock.name, commit);
      if (!held.ok) throw new Error(held.warning);
    } else commit();
  } finally {
    rmSync(tmp, { force: true });
  }
}
