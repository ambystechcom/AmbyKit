import { stringifyUpdate } from "./json-numbers.js";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CONFIG_SCHEMA_VERSION, readSchemaVersion } from "./config-schema.js";
import { writeFileAtomic } from "./fleet/lock.js";
import type { AmbyConfig, FleetConfig } from "./types.js";

const configSchema = z.object({
  version: z.string().default("0.0.0"),
  schemaVersion: z.number().int().positive().optional(),
  legacyWarning: z.boolean().optional(),
  tools: z.array(z.string()).default([]),
  manageRules: z.boolean().optional(),
  worktrees: z.boolean().optional(),
  dashboard: z
    .object({
      activeMinutes: z.number().positive().optional(),
      idleMinutes: z.number().positive().optional(),
      icons: z.enum(["nerd", "unicode", "ascii", "auto"]).optional(),
    })
    .optional(),
  mcp: z.object({ enabled: z.boolean() }).optional(),
  fleet: z
    .object({
      stallMinutes: z.number().positive().optional(),
      restartLimit: z.number().int().min(0).optional(),
      concurrency: z
        .object({ total: z.number().int().positive().optional(), perType: z.number().int().positive().optional() })
        .optional(),
      roundLimit: z.number().int().positive().optional(),
      tickSeconds: z.number().positive().optional(),
      budgets: z.record(z.string(), z.number()).optional(),
      workerModel: z.string().optional(),
      stopGraceMinutes: z.number().positive().optional(),
      runners: z.array(z.string()).optional(),
      allowedCommands: z.array(z.string().min(1)).optional(),
    })
    .optional(),
  plugins: z.record(z.string(), z.string()).optional(),
  trace: z
    .object({
      roots: z.array(z.string()).optional(),
      ignore: z.array(z.string()).optional(),
    })
    .optional(),
  decisions: z
    .object({
      danglingCitation: z.enum(["error", "warning"]).optional(),
    })
    .optional(),
});

/** The fleet settings with every default filled in (feature 025, data-model "Config additions"). */
export interface FleetSettings {
  stallMinutes: number;
  restartLimit: number;
  concurrency: { total: number; perType: number };
  roundLimit: number;
  tickSeconds: number;
  budgets: Record<string, number>;
  workerModel?: string;
  stopGraceMinutes: number;
  runners: string[];
  /** Shell commands a headless job may run besides `ambykit` (`fleet.allowedCommands`). */
  allowedCommands: string[];
}

export const FLEET_DEFAULTS = {
  stallMinutes: 15,
  restartLimit: 2,
  concurrency: { total: 3, perType: 2 },
  roundLimit: 3,
  tickSeconds: 30,
  stopGraceMinutes: 10,
  allowedCommands: ["npm test", "npx vitest", "npm run typecheck"],
} as const;

/** Resolve `config.fleet` against the defaults; the single place those numbers live. */
export function fleetSettings(config: { fleet?: FleetConfig } | null | undefined): FleetSettings {
  const f = config?.fleet ?? {};
  return {
    stallMinutes: f.stallMinutes ?? FLEET_DEFAULTS.stallMinutes,
    restartLimit: f.restartLimit ?? FLEET_DEFAULTS.restartLimit,
    concurrency: {
      total: f.concurrency?.total ?? FLEET_DEFAULTS.concurrency.total,
      perType: f.concurrency?.perType ?? FLEET_DEFAULTS.concurrency.perType,
    },
    roundLimit: f.roundLimit ?? FLEET_DEFAULTS.roundLimit,
    tickSeconds: f.tickSeconds ?? FLEET_DEFAULTS.tickSeconds,
    budgets: f.budgets ?? {},
    ...(f.workerModel ? { workerModel: f.workerModel } : {}),
    stopGraceMinutes: f.stopGraceMinutes ?? FLEET_DEFAULTS.stopGraceMinutes,
    runners: f.runners ?? [],
    allowedCommands: f.allowedCommands ?? [...FLEET_DEFAULTS.allowedCommands],
  };
}

/** Path to a project's config file. */
export function configPath(projectRoot: string): string {
  return join(projectRoot, ".amby", "config.json");
}

/** Read `.amby/config.json`, or return defaults if absent. */
export function loadConfig(projectRoot: string): AmbyConfig {
  const path = configPath(projectRoot);
  if (!existsSync(path)) return { version: "0.0.0", tools: [] };
  const parsed = configSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  return parsed;
}

/** Write `.amby/config.json` deterministically (2-space, trailing newline). Replaces the whole file: commands that change
 * an existing config go through `planConfigUpdate`/`writeConfigUpdate`, which keep every key they do not change. */
export function saveConfig(projectRoot: string, config: AmbyConfig): void {
  const path = configPath(projectRoot);
  writeFileAtomic(path, JSON.stringify(config, null, 2) + "\n", { lock: { root: projectRoot, name: "config" } });
}

/** A planned change to `.amby/config.json`: the config commands read, and the exact text to write. */
export type ConfigUpdatePlan =
  | { ok: true; config: AmbyConfig; text: string; changed: boolean; existed: boolean; before: string | null }
  | { ok: false; reason: string };

/**
 * Plan a change to `.amby/config.json` without writing it. `patch` receives a copy of the file's raw JSON object (empty
 * when there is no file) and returns the next object; every key it leaves alone is written back as it was, unknown and
 * extension keys included, in their order. A config from a newer AmbyKit (`schemaVersion` above this release's) or one
 * that is not a JSON object is refused, so it is never rewritten; so is a result whose known fields do not validate.
 * Commands plan before they emit anything, so a refusal leaves the whole project unchanged.
 */
export function planConfigUpdate(projectRoot: string, patch: (raw: Record<string, unknown>) => Record<string, unknown>): ConfigUpdatePlan {
  const path = configPath(projectRoot);
  const file = ".amby/config.json";
  const existed = existsSync(path);
  const before = existed ? readFileSync(path, "utf8") : null;
  let raw: unknown = {};
  if (before !== null) {
    try {
      raw = JSON.parse(before);
    } catch (e) {
      return { ok: false, reason: `${file} is not valid JSON (${(e as Error).message.split("\n")[0]}); it was left unchanged. Fix it, then run the command again.` };
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: `${file} is not a JSON object; it was left unchanged.` };
  }
  const version = readSchemaVersion(raw);
  if (version > CONFIG_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: `${file} is from a newer AmbyKit (schemaVersion ${version}; this release understands ${CONFIG_SCHEMA_VERSION}). Nothing was written. Upgrade the AmbyKit CLI and run the command again.`,
    };
  }
  const next = patch(structuredClone(raw as Record<string, unknown>));
  const parsed = configSchema.safeParse(next);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? issue.path.join(".") : "config";
    return { ok: false, reason: `${file} would not be valid (${where}: ${issue?.message ?? "invalid"}); nothing was written.` };
  }
  const text = stringifyUpdate(before, next, 2) + "\n";
  return { ok: true, config: parsed.data, text, changed: before === null || text !== before, existed, before };
}

/** Write a planned config update atomically (temp file, then rename); a plan that changes nothing writes nothing. */
export function writeConfigUpdate(projectRoot: string, plan: Extract<ConfigUpdatePlan, { ok: true }>): void {
  if (!plan.changed) return;
  writeFileAtomic(configPath(projectRoot), plan.text, { expected: plan.before, lock: { root: projectRoot, name: "config" } });
}
