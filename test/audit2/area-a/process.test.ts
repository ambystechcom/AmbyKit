import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it } from "vitest";
import { createNodeProcessPort } from "../../../src/cli/run-process.js";
import { powershellScript, shellScript } from "../../../src/cli/run-script.js";
import { RUNNERS } from "../../../src/core/runners.js";
import { read, temp } from "./fixtures.js";

it("A22 failed Windows tree termination bounds capture even if a descendant inherits stdout", async () => {
  const cwd = temp();
  writeFileSync(join(cwd, "parent.cjs"), 'require("node:child_process").spawn(process.execPath,["child.cjs"],{stdio:["ignore","inherit","ignore"]});');
  writeFileSync(join(cwd, "child.cjs"), 'require("node:fs").writeFileSync("ready",""); setTimeout(()=>console.log("late"),2500);');
  const port = createNodeProcessPort({ platform: "win32", killGraceMs: 75, treeKill: () => { throw Error("helper failed"); } });
  const exe = join(cwd, "shim.cmd");
  writeFileSync(exe, "@echo off\r\nnode child.cjs\r\n");
  const shim = process.platform === "win32" ? { exe, args: [] } : { exe: process.execPath, args: ["parent.cjs"] };
  const h = port.spawn({ ...shim, captureStdout: true, cwd });
  for (let i = 0; i < 500 && !existsSync(join(cwd, "ready")); i++) await delay(10);
  h.kill();
  expect(existsSync(join(cwd, "ready"))).toBe(true);
  const end = await Promise.race([h.exited, delay(1200, null, { ref: false })]);
  expect(end).not.toBeNull();
  expect(h.alive()).toBe(false);
  expect(port.isAlive(h.pid!)).toBe(false);
});

function scripts(code: number) {
  const cwd = temp().replaceAll("\\", "/");
  const args = [...RUNNERS[0]!.invoke({ prompt: "Hello" }).args, "two words", 'a"b', "trail slash\\", ""];
  writeFileSync(join(cwd, "recorder.cjs"), 'require("node:fs").writeFileSync("args.json",JSON.stringify(process.argv.slice(2)));process.exit(' + code + ');');
  const entry = { lane: "lane-1-1", full: "001-alpha.lane-1-1", assistant: "claude", cwd, display: "", promptFile: "", prompt: "",
    command: { exe: process.execPath.replaceAll("\\", "/"), args: ["recorder.cjs", ...args] } };
  const ps = powershellScript("001-alpha", [entry], 1);
  const sh = shellScript("001-alpha", [entry], 1);
  writeFileSync(join(cwd, "launch.ps1"), ps);
  writeFileSync(join(cwd, "launch.sh"), sh);
  const run = (cmd: string, argv: string[]) => spawnSync(cmd, argv, { cwd, windowsHide: true, encoding: "utf8" });
  const native = process.platform === "win32" ? run("pwsh", ["-NoProfile", "-NonInteractive", "-File", "launch.ps1"]) : run("sh", ["launch.sh"]);
  return { native, cwd, args, ps, sh };
}

it("A23 preserves the full Claude argv and paths with spaces", () => {
  const { native, cwd, args, ps } = scripts(0);
  expect(native.status, native.stderr).toBe(0);
  expect(JSON.parse(read(cwd, "args.json"))).toEqual(args);
  expect(ps).not.toContain("-ArgumentList @(");
});

it("A24 fails the batch after a worker returns nonzero on either platform", () => {
  const { native, cwd, ps, sh } = scripts(7);
  expect(existsSync(join(cwd, "args.json")), native.stderr).toBe(true);
  expect(native.status).not.toBe(0);
  expect(ps).toContain("ExitCode");
  expect(sh).toMatch(/wait "\$/);
});
