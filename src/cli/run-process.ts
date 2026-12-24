import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { win32 } from "node:path";

/**
 * The process edge (feature 028): the only place `ambykit run` uses `node:child_process`. Everything else
 * depends on `ProcessPort`, so tests drive the supervisor with a fake port and a fake clock and never start a
 * model (Principle 5).
 */

export interface SpawnSpec {
  exe: string;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
  /** Written to the process's stdin, then closed. */
  stdin?: string;
  /** Keep the process's stdout (its last `STDOUT_LIMIT` characters) and hand it back with the exit. */
  captureStdout?: boolean;
}

export interface ExitInfo {
  code: number | null;
  signal: string | null;
  /** The captured stdout, when the spawn asked for it. */
  stdout?: string;
  /** Direct termination left a pipe open in another process. Do not relaunch into that checkout. */
  incompleteShutdown?: boolean;
}

/** A result object is small; the cap only stops a runaway process from growing memory without bound. */
export const STDOUT_LIMIT = 1_000_000;

export interface ProcessHandle {
  pid: number | undefined;
  alive(): boolean;
  exited: Promise<ExitInfo>;
  kill(signal?: "SIGTERM" | "SIGKILL"): void;
}

export interface ProcessPort {
  spawn(spec: SpawnSpec): ProcessHandle;
  /** Whether a process from an earlier session is still running (used by `--continue-run`). */
  isAlive(pid: number): boolean;
  /** Stop a process by pid, for a process this session did not spawn. */
  kill(pid: number, signal?: "SIGTERM" | "SIGKILL"): void;
}

/** Windows ships assistants as `.cmd` shims, which `spawn` cannot run directly; resolve the executable first. */
export function resolveExecutable(
  exe: string,
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
  exists: (p: string) => boolean = existsSync,
): string {
  if (platform !== "win32") return exe;
  if (/[\\/]/.test(exe) && exists(exe)) return exe;
  const exts = (env["PATHEXT"] ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean);
  const dirs = (env["PATH"] ?? env["Path"] ?? "").split(win32.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const ext of ["", ...exts]) {
      const candidate = win32.join(dir, exe + ext);
      if (exists(candidate) && (ext !== "" || /\.[a-z]+$/i.test(exe))) return candidate;
    }
  }
  return exe;
}

/** `.cmd` and `.bat` files must run through `cmd.exe`; everything else spawns directly. */
export function windowsCommand(resolved: string, args: string[]): { exe: string; args: string[]; verbatim: boolean } {
  if (!/\.(cmd|bat)$/i.test(resolved)) return { exe: resolved, args, verbatim: false };
  const quote = (a: string): string => (/^[A-Za-z0-9_@%+=:,./\\-]+$/.test(a) ? a : `"${a.replace(/"/g, '""')}"`);
  return { exe: "cmd.exe", args: ["/d", "/s", "/c", `"${[resolved, ...args].map(quote).join(" ")}"`], verbatim: true };
}

/** The helper that ends a process tree on Windows; it reports its own failure with `error` or a nonzero exit. */
export type TreeKill = (pid: number) => Pick<ChildProcess, "once">;

const taskkill: TreeKill = (pid) => spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });

/** How long a kill waits for the process to end before it ends it directly (B08). */
export const KILL_GRACE_MS = 3_000;

export interface NodePortOptions {
  platform?: NodeJS.Platform;
  /** Replaces `taskkill` (tests: a helper that fails). */
  treeKill?: TreeKill;
  killGraceMs?: number;
}

class NodeHandle implements ProcessHandle {
  private done = false;
  private killing = false;
  private childExited = false;
  readonly exited: Promise<ExitInfo>;
  constructor(
    private readonly child: ChildProcess,
    capture = false,
    private readonly opts: Required<NodePortOptions> = { platform: process.platform, treeKill: taskkill, killGraceMs: KILL_GRACE_MS },
  ) {
    let out = "";
    if (capture) {
      child.stdout?.setEncoding("utf8");
      child.stdout?.on("data", (d: string) => {
        out += d;
        if (out.length > STDOUT_LIMIT) out = out.slice(-STDOUT_LIMIT);
      });
    }
    this.exited = new Promise((resolve) => {
      let drain: NodeJS.Timeout | undefined;
      const finish = (code: number | null, signal: NodeJS.Signals | null, incomplete = false): void => {
        if (this.done) return;
        clearTimeout(drain);
        this.done = true;
        resolve({ code, signal, ...(capture ? { stdout: out } : {}), ...(incomplete ? { incompleteShutdown: true } : {}) });
      };
      child.on("error", () => {
        // Failure to signal a live child is not confirmation that it went away.
        if (child.pid === undefined) finish(127, null);
      });
      child.once("exit", (code, signal) => {
        this.childExited = true;
        if (!capture) return finish(code, signal);
        // A descendant of a shim may keep the pipe open even after the recorded process exits.
        drain = setTimeout(() => {
          finish(code, signal, true);
          child.stdout?.destroy();
        }, this.opts.killGraceMs);
      });
      if (capture) child.once("close", (code, signal) => finish(code, signal));
    });
  }
  get pid(): number | undefined {
    return this.child.pid;
  }
  alive(): boolean {
    return !this.done;
  }
  kill(signal: "SIGTERM" | "SIGKILL" = "SIGTERM"): void {
    if (this.done || this.childExited || this.child.pid === undefined) return;
    if (this.opts.platform === "win32") {
      // Windows has no signals: terminate the whole tree, as a shim spawns a child. The helper can fail (it exits
      // nonzero, or cannot start); then, or if the process is still running after the grace period, end the process
      // directly, so `exited` always settles (B08).
      if (this.killing) return;
      this.killing = true;
      const direct = (): void => {
        if (this.done || this.childExited) return;
        try {
          this.child.kill();
        } catch {
          /* already gone */
        }
      };
      const timer = setTimeout(direct, this.opts.killGraceMs);
      timer.unref?.();
      void this.exited.then(() => clearTimeout(timer));
      try {
        const helper = this.opts.treeKill(this.child.pid);
        helper.once("error", direct);
        helper.once("exit", (code: number | null) => {
          if (code !== 0) direct();
        });
      } catch {
        direct();
      }
      return;
    }
    this.child.kill(signal);
  }
}

/** The real process port; `opts` exists for tests of the Windows kill path. */
export function createNodeProcessPort(opts: NodePortOptions = {}): ProcessPort {
  const handleOpts: Required<NodePortOptions> = {
    platform: opts.platform ?? process.platform,
    treeKill: opts.treeKill ?? taskkill,
    killGraceMs: opts.killGraceMs ?? KILL_GRACE_MS,
  };
  return {
    spawn(spec) {
      const resolved = windowsCommand(resolveExecutable(spec.exe), spec.args);
      const child = spawn(resolved.exe, resolved.args, {
        cwd: spec.cwd,
        env: { ...process.env, ...(spec.env ?? {}) },
        stdio: ["pipe", spec.captureStdout ? "pipe" : "ignore", "ignore"],
        windowsHide: true,
        windowsVerbatimArguments: resolved.verbatim,
      });
      child.stdin?.on("error", () => undefined);
      child.stdin?.end(spec.stdin ?? "");
      return new NodeHandle(child, spec.captureStdout === true, handleOpts);
    },
    isAlive(pid) {
      try {
        process.kill(pid, 0);
        return true;
      } catch (err) {
        return (err as NodeJS.ErrnoException).code === "EPERM";
      }
    },
    kill(pid, signal = "SIGTERM") {
      try {
        process.kill(pid, signal);
      } catch {
        /* already gone */
      }
    },
  };
}

export const nodeProcessPort: ProcessPort = createNodeProcessPort();
