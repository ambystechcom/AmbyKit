import { lstatSync, readlinkSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type {
  AbstractTool,
  CommandSpec,
  CommandSurface,
  EmittedFile,
  Role,
  RulesContext,
} from "../core/types.js";
import { buildPointerRegion } from "../core/rules.js";
import { BaseEmitter, MCP_COMMAND } from "./base-emitter.js";

/**
 * Claude Code emitter. Emits slash commands to `.claude/commands/amby.*.md` and a `CLAUDE.md`
 * bridge that imports `@AGENTS.md` (Claude Code does not read AGENTS.md natively). The VS Code
 * extension shares this exact output.
 */
export class ClaudeEmitter extends BaseEmitter {
  readonly toolId = "claude";
  readonly displayName = "Claude Code";
  readonly commandSurface: CommandSurface = "commands";
  readonly commandDir = ".claude/commands";

  protected override readonly toolNameMap: Record<AbstractTool, string> = {
    read: "Read",
    write: "Write",
    edit: "Edit",
    bash: "Bash",
  };

  protected override commandFrontmatter(spec: CommandSpec): Array<[string, string]> {
    return [
      ["description", this.yamlQuote(spec.description)],
      ["argument-hint", this.yamlQuote(spec.argumentHint)],
      ["allowed-tools", this.mappedTools(spec)],
    ];
  }

  /**
   * Phases without shell access still run the `ambykit <verb>` lines their prompt names (the activity
   * self-report, feature 017 FR-020; `trace`, feature 024 FR-021), so they get only those verbs, each
   * scoped with Claude's `Bash(prefix:*)` rule — no prompt, and no other shell use. A verb counts only
   * when the body invokes it inside a code span, so a prose mention grants nothing.
   */
  protected override mappedTools(spec: CommandSpec): string {
    const tools = super.mappedTools(spec);
    if (spec.allowedTools.includes("bash")) return tools;
    const verbs = [...new Set([...spec.body.matchAll(/`ambykit ([a-z][a-z-]*)[ `]/g)].map((m) => m[1]!))];
    return verbs.length ? `${tools}, ${verbs.map((v) => `Bash(ambykit ${v}:*)`).join(", ")}` : tools;
  }

  /** Project `.mcp.json`, `mcpServers.ambykit` (verified in `specs/025-mcp-server/research.md`). */
  override mcpFiles(_ctx: RulesContext): EmittedFile[] {
    return [this.mcpFile(".mcp.json", "mcpServers", { type: "stdio", ...MCP_COMMAND })];
  }

  override mcpSkipReason(): string | null {
    return null;
  }

  /** Sub-agents at `.claude/agents/<name>.md` — `name` + `description` required (verified, feature 013). */
  protected override roleFiles(roles: Role[], _ctx: RulesContext): EmittedFile[] {
    return roles.map((role) => ({
      path: `.claude/agents/${this.personaName(role)}.md`,
      contents:
        `${this.renderFrontmatter([
          ["name", this.personaName(role)],
          ["description", this.yamlQuote(this.personaDescription(role))],
          ["tools", "Read, Grep, Glob"],
        ])}\n${this.personaBody(role)}\n`,
      scope: "project",
    }));
  }

  /**
   * The write-capable worker at `.claude/agents/amby-worker.md` (feature 019). Same verified frontmatter as the
   * review roles, but with write tools; `model` is emitted only when `fleet.workerModel` is set (FR-005).
   */
  protected override workerFiles(worker: NonNullable<RulesContext["worker"]>, ctx: RulesContext): EmittedFile[] {
    const pairs: Array<[string, string]> = [
      ["name", `amby-${worker.id}`],
      ["description", this.yamlQuote(worker.description)],
      ["tools", "Read, Write, Edit, Bash, Grep, Glob"],
    ];
    if (ctx.workerModel) pairs.push(["model", this.yamlQuote(ctx.workerModel)]);
    return [
      { path: `.claude/agents/amby-${worker.id}.md`, contents: `${this.renderFrontmatter(pairs)}
${this.workerBody(worker)}
`, scope: "project" },
    ];
  }

  protected override rulesFiles(ctx: RulesContext & { projectRoot?: string }): EmittedFile[] {
    // A direct link imports the shared rules already. A pointer merge would overwrite its own target.
    if (ctx.projectRoot) {
      const bridge = join(ctx.projectRoot, "CLAUDE.md");
      if (lstatSync(bridge, { throwIfNoEntry: false })?.isSymbolicLink()) {
        const target = resolve(ctx.projectRoot, readlinkSync(bridge));
        if (relative(ctx.projectRoot, target) === "AGENTS.md") return [];
      }
    }
    // The `@AGENTS.md` import must stay on line 1 (Claude does not read AGENTS.md natively). It is
    // the `requiredPrefix` so a brownfield merge re-adds it if missing (FR-011); the AmbyKit body is
    // a pointer region spliced non-destructively into any existing CLAUDE.md (FR-001).
    const region = buildPointerRegion(
      "The `/amby.*` slash commands live in `.claude/commands/` (Claude reads `AGENTS.md` via the import above).",
    );
    const contents = `@AGENTS.md\n\n${region}`;
    return [{ path: "CLAUDE.md", contents, scope: "project", merge: "region", requiredPrefix: "@AGENTS.md" }];
  }
}
