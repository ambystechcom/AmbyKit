/**
 * Prompts for headless jobs (feature 028, FR-004, Principle 3). A lane's prompt carries only what the
 * assistant cannot get cheaper elsewhere: its task IDs, the artifacts by `@path` reference, and the files it
 * owns. Task text, the spec and the plan are never copied in: the assistant reads them by reference.
 */

export interface PromptLane {
  feature: string;
  /** Full lane name `NNN-slug.lane-p-k`. */
  lane: string;
  phase: number;
  tasks: { id: string; paths: string[] }[];
}

export interface LanePromptOptions {
  /** Run id, so reports and directives name it. */
  run: string;
  /** `@` reference targets that exist, relative to the lane checkout (spec, plan, tasks, tests). */
  artifacts: string[];
  /** Task IDs still unchecked; checked ones are not listed (a restart repeats no completed task). */
  open?: string[];
  /** Review finding IDs returned to the worker; when present the prompt is a fix round, not a build. */
  findings?: string[];
  /** The protocol wording shared with spec 019's worker persona (reporting cadence and directive text). */
  protocol?: string;
  /** The run directory relative to the project root; `.amby/fleet/<run>` for a single run, nested in a fleet's directory for a fleet's (feature 031). */
  runDir?: string;
  /** The assistant id the lane runs on (`config.tools` id, e.g. `claude`); `ambykit activity` requires it as `--agent`. */
  assistant?: string;
  /** Shell commands the worker may run besides `ambykit` (`fleet.allowedCommands`), to check its work before ticking. */
  commands?: readonly string[];
}

export const shortName = (lane: string): string => lane.slice(lane.lastIndexOf(".lane-") + 1);

export function buildLanePrompt(lane: PromptLane, opts: LanePromptOptions): string {
  const open = opts.open ?? lane.tasks.map((t) => t.id);
  const refs = opts.artifacts.map((a) => `@${a}`).join(" ");
  const own = [...new Set(lane.tasks.filter((t) => open.includes(t.id)).flatMap((t) => t.paths))];
  const name = shortName(lane.lane);
  const lines: string[] = [];
  if (opts.findings && opts.findings.length > 0) {
    lines.push(`You are the worker of lane ${name} of ${lane.feature} (run ${opts.run}). Fix exactly these review findings and nothing else: ${opts.findings.join(", ")}.`);
    lines.push(`Read: ${refs}. The findings are in the verdict files under ${opts.runDir ?? `.amby/fleet/${opts.run}`}/verdicts/. Report one line per ID: <id>: fixed (<files>).`);
  } else {
    lines.push(
      `You are the worker of lane ${name} of ${lane.feature} (run ${opts.run}), phase ${lane.phase}. Build only these tasks, in order, and check each off in tasks.md: ${open.join(", ") || "(none left)"}.`,
    );
    lines.push(`Read: ${refs}.`);
  }
  if (own.length > 0) lines.push(`Edit only the files you own: ${own.join(", ")}.`);
  // dogfood G6: `ambykit trace` counts a test only by a title that starts with the qualified id, in a plain it/test
  lines.push(`Name each test you add \`${featureNumber(lane.feature)}:FR-###: …\` in a plain it/test (not .each), so \`ambykit trace\` counts it.`);
  if (opts.commands && opts.commands.length > 0) {
    lines.push(`Check your work before you tick a task: you may run ${opts.commands.map((c) => `\`${c}\``).join(", ")} (no other shell command besides ambykit).`);
    lines.push(PLAIN_COMMANDS);
  }
  lines.push(
    `Report: ambykit activity ${lane.feature} --agent=${opts.assistant ?? "<your tool id>"} --phase=implement --task=T### --lane=${name} --state=<working|waiting|blocked|done> --run=${opts.run}; then read your directive with: ambykit fleet directive ${lane.feature} ${name} --run=${opts.run}.`,
  );
  if (opts.protocol) lines.push(opts.protocol);
  return lines.join("\n");
}

export type ReviewRole = "qa" | "architect";

export interface RolePromptInput {
  role: ReviewRole;
  feature: string;
  lane: string;
  phase: number;
  round: number;
  run: string;
  /** The role file by reference, e.g. `.amby/roles/qa.md`. */
  roleFile: string;
  /** The phase's `**Verify:**` line, verbatim; absent when the phase has none or this lane is not its last stage. */
  verify?: string;
  /**
   * Set when the lane is an earlier stage of its phase (more of the phase's tasks run after it): the lane's own task ids.
   * The reviewer then judges those tasks only and is not given the phase's Verify line (later stages complete it).
   */
  stageTasks?: string[];
  /**
   * Set with `stageTasks` when the lane is one of several parallel lanes of its phase's last stage (dogfood G3): the
   * phase's Verify line needs every lane's work, so it runs once on the merged code (`buildPhaseCheckPrompt`), not here.
   */
  sharedStage?: boolean;
  artifacts: string[];
  /** The verdict file the role writes, relative to the run directory. */
  verdictFile: string;
  /** The run directory relative to the project root (default `.amby/fleet/<run>`); a fleet's runs are nested (feature 031). */
  runDir?: string;
}

/**
 * Headless jobs are allowed each command as a prefix rule, so a pipe, chain or redirect adds a piece that is refused (the 2.0
 * dogfood re-run: T030 failed twice on `npm run typecheck 2>&1 | Select-Object -Last 5`).
 */
export const PLAIN_COMMANDS =
  "Run each shell command on its own: no pipes, `;` or `&&` chains, and no redirects (each extra piece is refused); its whole output comes back to you. Split a check joined with `&&` into separate runs.";

/** QA and architect jobs: the role by `@` reference, the phase's Verify line, and where to write the verdict. */
export function buildRolePrompt(input: RolePromptInput): string {
  const refs = input.artifacts.map((a) => `@${a}`).join(" ");
  return [
    `Act as the ${input.role} reviewer: follow @${input.roleFile}. Review lane ${shortName(input.lane)} of ${input.feature}, phase ${input.phase}, round ${input.round}. Read: ${refs}.`,
    input.stageTasks && input.sharedStage
      ? `This lane is one of the parallel lanes of phase ${input.phase}'s last stage: the phase's Verify line runs once on the merged code after they all merge, so do not run it here. Judge only this lane's tasks (${input.stageTasks.join(", ")}) against the spec and plan; you may run the project's test and typecheck commands on them.`
      : input.stageTasks
      ? `This lane is an earlier stage of phase ${input.phase}: later stages build the phase's other tasks, so do not run the phase's Verify line. Judge only this lane's tasks (${input.stageTasks.join(", ")}) against the spec and plan; you may run the project's test and typecheck commands on them.`
      : input.verify
        ? `Run this check and judge its result: ${input.verify}`
        : "The phase has no Verify line: review the lane's diff against the plan.",
    PLAIN_COMMANDS,
    ...(input.role === "qa" ? [`A test covers a requirement only if its title starts with \`${featureNumber(input.feature)}:FR-###:\` in a plain it/test (not .each); a lane test without one is a finding.`] : []),
    `Write your verdict to ${input.runDir ?? `.amby/fleet/${input.run}`}/${input.verdictFile} as JSON: {"verdict":"pass"|"fail","findings":[{"id","severity","finding","fix"}]}. A fail needs at least one finding with an id. Edit no other file.`,
  ].join("\n");
}

export interface PhaseCheckPromptInput {
  feature: string;
  phase: number;
  /** The short names of the lanes whose merged work the check judges. */
  lanes: string[];
  run: string;
  round: number;
  /** The phase's `**Verify:**` line, verbatim. */
  verify: string;
  artifacts: string[];
  /** The verdict file, relative to the run directory. */
  verdictFile: string;
  runDir: string;
}

/**
 * The phase check on the merged code (dogfood G3): after every parallel lane of a phase's last stage has merged, one QA
 * job runs the phase's Verify line in the feature branch's checkout, where all of the phase's work is together.
 */
export function buildPhaseCheckPrompt(input: PhaseCheckPromptInput): string {
  const refs = input.artifacts.map((a) => `@${a}`).join(" ");
  return [
    `Act as the qa reviewer: follow @.amby/roles/qa.md. Phase ${input.phase} of ${input.feature} has merged (lanes ${input.lanes.join(", ")}); this checkout holds the merged code. Round ${input.round}. Read: ${refs}.`,
    `Run this check and judge its result: ${input.verify}`,
    PLAIN_COMMANDS,
    `Write your verdict to ${input.runDir}/${input.verdictFile} as JSON: {"verdict":"pass"|"fail","findings":[{"id","severity","finding","fix"}]}. A fail needs at least one finding with an id. Edit no other file.`,
  ].join("\n");
}

/** The feature's number (`037` from `037-adr-citation-severity`), the prefix of its qualified ids. */
function featureNumber(feature: string): string {
  return /^\d+/.exec(feature)?.[0] ?? "NNN";
}
