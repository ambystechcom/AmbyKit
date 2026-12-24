import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { BaseCommand, stringFlag, type CliOptions } from "./base-command.js";
import { applyFiles, writeIfAbsent } from "./io/fsops.js";
import { buildEmittedFiles } from "../core/emit.js";
import { classifyProject, describeSignals } from "../core/classify.js";
import { planConfigUpdate, writeConfigUpdate } from "../core/config.js";
import { movedTargetRefusals } from "../core/moved-targets.js";
import { packageVersion, templatesDir } from "../core/paths.js";
import { installArtifactTemplates, plannedRoles } from "../core/scaffold.js";
import { getTarget, TARGETS } from "../emitters/index.js";
import { banner } from "./ui/banner.js";
import { confirm, multiSelect } from "./ui/interactive/prompt.js";
import { toolOptions } from "./ui/tool-options.js";
import type { AmbyConfig, CommandSpec, RulesContext } from "../core/types.js";
import { buildRegistry } from "../plugins/registry.js";

/**
 * Project paths that name one assistant without doubt (audit B36), from the per-tool paths in docs/tool-compatibility.md.
 * Shared or ambiguous paths are left out: `.agents/` (Codex, Pi and Antigravity), `.github/` alone (any repository), and
 * `AGENTS.md` (every target). `.cursor/` serves Cursor and Cursor CLI alike and selects `cursor`, whose rules Cursor CLI reads.
 */
export const DETECTION_MARKERS: ReadonlyArray<{ tool: string; paths: string[] }> = [
  { tool: "claude", paths: [".claude", "CLAUDE.md"] },
  { tool: "copilot", paths: [".github/copilot-instructions.md", ".github/prompts", ".github/instructions"] },
  { tool: "cursor", paths: [".cursor"] },
  { tool: "opencode", paths: [".opencode", "opencode.json"] },
  { tool: "codex", paths: [".codex"] },
  { tool: "gemini", paths: [".gemini", "GEMINI.md"] },
  { tool: "llxprt", paths: [".llxprt", "LLXPRT.md"] },
  { tool: "qwen", paths: [".qwen"] },
  { tool: "kilo", paths: [".kilo"] },
  { tool: "augment", paths: [".augment"] },
  { tool: "windsurf", paths: [".windsurf"] },
  { tool: "kiro", paths: [".kiro"] },
];

/** The targets whose markers exist in the project, in marker order; empty when none do. */
export function detectTools(projectRoot: string, exists: (p: string) => boolean = existsSync): string[] {
  return DETECTION_MARKERS.filter((m) => getTarget(m.tool) && m.paths.some((p) => exists(join(projectRoot, p)))).map((m) => m.tool);
}

export class InitCommand extends BaseCommand {
  readonly name = "init";
  readonly summary = "Scaffold AmbyKit into a project and emit tool files.";
  readonly usage = "ambykit init [dir] [--tools=claude,...] [--yes] [--dry-run]";
  protected override requiresProject = false;

  /** Banner prints before the version warning, via the shared run() preamble hook (feature 010). */
  protected override preamble(): string | null {
    return banner();
  }

  protected async execute(opts: CliOptions): Promise<number> {
    const target = resolve(opts.cwd, opts.positionals[0] ?? ".");

    // Detect and report brownfield vs greenfield (US-3). The write path is non-destructive either
    // way, so this is informational; on an existing project it reassures that docs are preserved.
    const { mode, signals } = classifyProject(target);
    if (mode === "brownfield") {
      this.info(`Detected an existing (brownfield) project — ${describeSignals(signals)}.`);
      this.info("Existing agent docs will be preserved; AmbyKit updates only its own section.");
    } else {
      this.debug("Detected a greenfield project.");
    }

    // Re-running init on a configured project keeps every setting it does not change (B10), and a config from a newer
    // AmbyKit is refused before anything is written or emitted (B32b, 030:FR-014).
    const current = planConfigUpdate(target, (raw) => raw);
    if (!current.ok) {
      this.error(current.reason);
      return 1;
    }
    const existingTools = current.existed ? current.config.tools : [];
    const detected = detectTools(target);
    // Nothing configured and nothing detected: Claude Code is the default, and the run says so (B36).
    const defaultTools = (): string[] => (existingTools.length > 0 ? existingTools : detected.length > 0 ? detected : ["claude"]);

    // `--tools codex` (a space, not `=`) parses as a bare flag plus a directory named codex; refuse it before anything
    // is created there and show the documented form (B33).
    if (opts.flags.tools === true) {
      const guess = opts.positionals[0];
      this.error(
        "--tools needs a value written with `=`; nothing was created.",
        guess ? `Did you mean \`ambykit init --tools=${guess}\`? To initialize a directory named ${guess}, add --tools=<ids> too.` : "Example: ambykit init --tools=claude,cursor",
      );
      return 1;
    }
    const toolsFlag = stringFlag(opts, "tools");
    let tools: string[];
    if (toolsFlag !== undefined) {
      tools = toolsFlag.split(",").map((t) => t.trim()).filter(Boolean);
      if (tools.length === 0) {
        this.error("--tools needs at least one target, for example --tools=claude.");
        return 1;
      }
    } else if (this.caps.isTTY && !this.assumeYes) {
      // No --tools on an interactive terminal → prompt, preselecting detected tools (US-7, FR-015).
      // Keep configured aliases visible. Never drop a hidden entry when accepting the defaults.
      const options = toolOptions();
      for (const id of existingTools) {
        if (!options.some((o) => o.value === id)) options.push({ value: id, label: getTarget(id)?.displayName ?? id });
      }
      const picked = await multiSelect(this.caps, {
        message: "Select tools to configure",
        options,
        preselected: defaultTools(),
      });
      if (picked === null) {
        this.warn("Cancelled.");
        return 1;
      }
      tools = picked.length === 0 || (picked.length === existingTools.length && existingTools.every((id) => picked.includes(id)))
        ? defaultTools() : picked;
    } else {
      // Non-TTY (or --yes): keep a configured project's tools, else fall back to detection rather than blocking on a
      // prompt (FR-016).
      tools = defaultTools();
      if (existingTools.length === 0) {
        if (detected.length > 0) this.info(`Detected: ${detected.join(", ")} (from the files in this project). Pass --tools=<ids> to choose.`);
        else this.info("No assistant detected; using the default, claude. Pass --tools=<ids> to choose, for example --tools=cursor.");
      }
    }

    // A target that moved to an official plugin is not added: say how to install it first (feature 036, FR-006, FR-010).
    // Nothing is installed or written. There is no moved target before the 2.0 switch, so this is silent today.
    const movedRefused = movedTargetRefusals(tools, (t) => getTarget(t) !== undefined);
    if (movedRefused.length > 0) {
      for (const line of movedRefused) this.error(line);
      return 1;
    }
    const unknown = tools.filter((t) => !getTarget(t));
    if (unknown.length > 0) {
      this.error(
        `Unknown target(s): ${unknown.join(", ")}`,
        `Available: ${TARGETS.map((t) => t.id).join(", ")}`,
      );
      return 1;
    }

    // Worktree isolation opt-in (feature 012, FR-011a): asked only on an interactive terminal without
    // --yes; otherwise the default (disabled) is kept silently.
    let worktrees: boolean | undefined;
    if (!toolsFlag && this.caps.isTTY && !this.assumeYes) {
      const answer = await confirm(this.caps, {
        message: "Enable worktree isolation? (/amby.specify puts each new feature in .worktrees/<id>)",
        defaultValue: current.config.worktrees === true,
      });
      if (answer === null) {
        this.warn("Cancelled.");
        return 1;
      }
      worktrees = answer;
    }

    // Only the version stamp, the tool selection and an answered worktree prompt change; every other key is kept.
    const plan = planConfigUpdate(target, (raw) => {
      const next: Record<string, unknown> = { ...raw, version: packageVersion(), tools };
      if (worktrees === true) next["worktrees"] = true;
      else if (worktrees === false && "worktrees" in raw) next["worktrees"] = false;
      return next;
    });
    if (!plan.ok) {
      this.error(plan.reason);
      return 1;
    }
    const config: AmbyConfig = plan.config;

    // Scaffold .amby/ (constitution + config) unless present.
    const constitution = readFileSync(join(templatesDir(), "constitution.md"), "utf8")
      .replaceAll("{{PROJECT_NAME}}", basename(target))
      .replaceAll("{{VERSION}}", "1.0.0")
      .replaceAll("{{DATE}}", new Date().toISOString().slice(0, 10));

    if (!this.dryRun) {
      mkdirSync(join(target, "specs"), { recursive: true });
      writeIfAbsent(target, join(".amby", "constitution.md"), constitution);
      writeConfigUpdate(target, plan);
    }

    // Install artifact templates + reference docs into .amby/ (write-if-absent; project owns them).
    const templates = installArtifactTemplates(target, this.dryRun);
    if (templates.created.length > 0) {
      this.debug(`${this.dryRun ? "Would install" : "Installed"} ${templates.created.length} template/reference/role file(s).`);
    }

    const spin = this.spinner();
    spin.start(this.dryRun ? "Checking what would change…" : "Emitting tool files…");
    const files = buildEmittedFiles(target, config, this.dryRun ? previewTargets(target, templates.created) : undefined);
    const result = applyFiles(target, files, { dryRun: this.dryRun, includeUser: false });
    spin.stop();

    this.success(`${this.dryRun ? "Planned" : "Initialized"} AmbyKit in ${basename(target)} for: ${tools.join(", ")}`);
    this.printSummary(result);
    if (this.writeStatus(result) !== 0) return 1;
    if (!this.dryRun) for (const line of nextSteps(tools)) this.info(line);
    return 0;
  }
}

/**
 * The next step after init, by what each target can do (B37): only targets with a command surface get the `/amby.*`
 * commands; a rules-only target (Cursor CLI) follows the rules and is never told to run commands it does not have.
 */
export function nextSteps(tools: string[]): string[] {
  const named = tools.map((id) => ({ id, target: getTarget(id) }));
  const rulesOnly = named.filter((t) => t.target?.emitter.commandSurface === "none").map((t) => t.target!.emitter.displayName);
  const withCommands = named.filter((t) => t.target && t.target.emitter.commandSurface !== "none");
  const lines: string[] = [];
  if (withCommands.length > 0 || rulesOnly.length === 0) lines.push("Next: run /amby.constitution then /amby.specify in your assistant.");
  if (rulesOnly.length > 0) {
    const who = rulesOnly.join(" and ");
    lines.push(
      withCommands.length > 0
        ? `${who} is rules-only: it has no /amby.* commands and follows the AmbyKit rules in AGENTS.md; run the phases in an assistant above.`
        : `${who} is rules-only: it has no /amby.* commands. It follows the AmbyKit rules in AGENTS.md, so fill in .amby/constitution.md and write specs under specs/ with it; to run the workflow phases as commands, add an assistant that has them (for example \`ambykit add cursor\`).`,
    );
  }
  return lines;
}

/** Give the normal emission pipeline the roles that init would install, without writing or changing shared emitters. */
function previewTargets(root: string, created: string[]) {
  const roles = plannedRoles(root, created);
  if (!roles) return undefined;
  return buildRegistry(TARGETS.map((target) => ({
    ...target,
    emitter: new Proxy(target.emitter, {
      get(emitter, key) {
        if (key !== "emit") return Reflect.get(emitter, key);
        return (specs: CommandSpec[], ctx: RulesContext) => emitter.emit(specs, { ...ctx, roles });
      },
    }),
  })), []);
}
