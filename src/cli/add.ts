import { BaseCommand, type CliOptions } from "./base-command.js";
import { applyFiles } from "./io/fsops.js";
import { buildEmittedFiles } from "../core/emit.js";
import { loadConfig, planConfigUpdate, writeConfigUpdate } from "../core/config.js";
import { movedTargetRefusals } from "../core/moved-targets.js";
import { getTarget, TARGETS } from "../emitters/index.js";
import { multiSelect } from "./ui/interactive/prompt.js";
import { toolOptions } from "./ui/tool-options.js";
import { loadPluginSession } from "../plugins/session.js";
import { reportPlugins } from "../plugins/report.js";

export class AddCommand extends BaseCommand {
  readonly name = "add";
  readonly summary = "Add or refresh integration for one or more targets.";
  readonly usage = "ambykit add <tool...> [--dry-run]";

  protected async execute(opts: CliOptions): Promise<number> {
    const root = this.projectRoot(opts.cwd);
    // A config from a newer AmbyKit (or one that is not a JSON object) is never rewritten: refuse before asking, writing or
    // emitting anything (B32b, 030:FR-014).
    const current = planConfigUpdate(root, (raw) => raw);
    if (!current.ok) {
      this.error(current.reason);
      return 1;
    }
    // A plugin target is accepted only when its plugin loads (feature 027, FR-003, FR-006).
    const config = loadConfig(root);
    const session = await loadPluginSession(root, config);
    const registry = session?.registry;
    for (const line of reportPlugins(session).errors) this.warn(line);
    const available = `Available: ${(registry?.targets ?? TARGETS).map((t) => t.id).join(", ")}`;
    let targets = opts.positionals;
    if (targets.length === 0) {
      if (!this.caps.isTTY) {
        // Non-TTY + no target → error with guidance instead of blocking on a prompt (US-7, FR-016).
        this.error("Specify at least one target.", available);
        return 1;
      }
      const picked = await multiSelect(this.caps, {
        message: "Select tools to add",
        options: toolOptions(registry),
      });
      if (picked === null || picked.length === 0) {
        this.warn("Nothing selected.");
        return 1;
      }
      targets = picked;
    }
    // A target that moved to an official plugin that is not available here is not added; the message says how to install it
    // first (feature 036, FR-006, FR-010). Nothing is installed, written or saved.
    const movedRefused = movedTargetRefusals(targets, (t) => getTarget(t, registry) !== undefined);
    if (movedRefused.length > 0) {
      for (const line of movedRefused) this.error(line);
      return 1;
    }
    const unknown = targets.filter((t) => !getTarget(t, registry));
    if (unknown.length > 0) {
      this.error(`Unknown target(s): ${unknown.join(", ")}`, available);
      return 1;
    }

    // Other commands may have added tools while the prompt was open. Merge into the snapshot we commit.
    const plan = planConfigUpdate(root, (raw) => {
      const tools = raw.tools === undefined ? [] : raw.tools;
      if (!Array.isArray(tools)) return raw; // let the schema report an invalid tools field
      return { ...raw, tools: [...new Set([...tools, ...targets])] };
    });
    if (!plan.ok) {
      this.error(plan.reason);
      return 1;
    }
    if (!this.dryRun) writeConfigUpdate(root, plan);

    const spin = this.spinner();
    spin.start(this.dryRun ? "Checking what would change…" : "Emitting tool files…");
    const files = buildEmittedFiles(root, plan.config, registry);
    const result = applyFiles(root, files, { dryRun: this.dryRun, includeUser: false });
    spin.stop();

    this.success(`${this.dryRun ? "Would add" : "Added"}: ${targets.join(", ")}`);
    this.printSummary(result);
    return this.writeStatus(result);
  }
}
