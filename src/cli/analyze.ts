import { BaseCommand, flag, type CliOptions } from "./base-command.js";
import { analyzeProject, hasDecisionErrors, hasFormatErrors } from "../core/analyze.js";
import { describeConflict } from "../core/lanes.js";
import { describeSiblingRead } from "../core/sibling-reads.js";

/**
 * Machine-checkable consistency analysis of the story dependency graph — cycles, dangling
 * references, blocked vs buildable, orphans. Runs locally with zero model tokens (complements the
 * generative `/amby.analyze` phase). Exits non-zero on structural issues so CI can gate on it.
 */
export class AnalyzeCommand extends BaseCommand {
  readonly name = "analyze";
  readonly summary = "Validate the story dependency graph and parallel-lane file ownership.";
  readonly usage = "ambykit analyze [--json]";

  protected async execute(opts: CliOptions): Promise<number> {
    const root = this.projectRoot(opts.cwd);
    const report = analyzeProject(root);

    if (flag(opts, "json")) {
      this.info(JSON.stringify(report, null, 2));
      return report.issues.length > 0 || report.lanes.conflicts.length > 0 || hasDecisionErrors(report) || hasFormatErrors(report) ? 1 : 0;
    }

    const conflicts = report.lanes.conflicts;
    if (report.total === 0 && conflicts.length === 0 && !report.lanes.reads && !report.decisions && !report.formatIssues) {
      this.info("No user stories found.");
      return 0;
    }

    this.info(`Analyzed ${report.total} stories across the dependency graph.\n`);

    if (report.issues.length > 0) {
      this.error("Structural issues:");
      for (const issue of report.issues) this.info(`  [${issue.kind}] ${issue.message}`);
      this.info("");
    }

    if (conflicts.length > 0) {
      this.error("Lane conflicts:");
      for (const c of conflicts) this.info(`  ${describeConflict(c)}`);
      this.info("");
    }

    // Feature 039 (FR-003, FR-004): a [P] task naming a file a sibling [P] task of the same stage writes. Warnings
    // only: `lanes.reads` never joins the exit status.
    if (report.lanes.reads && report.lanes.reads.length > 0) {
      this.info("Parallel tasks reading a sibling's output:");
      for (const r of report.lanes.reads) this.warn(`  ${describeSiblingRead(r)}`);
      this.info("");
    }

    if (report.blocked.length > 0) {
      this.info("Blocked (waiting on unfinished dependencies):");
      for (const b of report.blocked) this.info(`  ${b.displayId} — blocked by ${b.on.join(", ")}`);
      this.info("");
    }

    // Feature 020: BLOCKED markers and DEVIATION notes on task lines. Warnings only: they never
    // change the exit status. Plain words, so the lines read the same without color or glyphs.
    if (report.blockedTasks && report.blockedTasks.length > 0) {
      this.info("Blocked tasks (BLOCKED markers):");
      for (const b of report.blockedTasks) {
        this.info(`  ${b.feature}:${b.task} — BLOCKED: ${b.reason === "" ? "(no reason given)" : b.reason}`);
      }
      this.info("");
    }
    if (report.deviations && report.deviations.length > 0) {
      this.info("Deviations (DEVIATION notes):");
      for (const d of report.deviations) this.info(`  ${d.feature}:${d.task} — DEVIATION: ${d.note}`);
      this.info("");
    }
    if (report.markerIssues && report.markerIssues.length > 0) {
      for (const m of report.markerIssues) this.warn(`Marker issue: ${m.message}`);
      this.info("");
    }

    // Feature 020 (FR-009): Verify findings. Warnings only (exit status unchanged). Missing Verify
    // lines are grouped per feature in text (one line each), listed per phase in --json.
    if (report.verifyIssues && report.verifyIssues.length > 0) {
      const failed = report.verifyIssues.filter((v) => v.kind === "failed");
      const missing = report.verifyIssues.filter((v) => v.kind === "missing");
      if (failed.length > 0) {
        this.info("Verify failed (last recorded result):");
        for (const v of failed) this.warn(`  ${v.phase} — Verify FAILED${v.why ? `: ${v.why}` : ""}`);
        this.info("");
      }
      if (missing.length > 0) {
        this.info("Phases with no Verify line:");
        const byFeature = new Map<string, number[]>();
        for (const v of missing) {
          const n = Number(v.phase.slice(v.phase.lastIndexOf("-") + 1));
          byFeature.set(v.feature, [...(byFeature.get(v.feature) ?? []), n]);
        }
        for (const [feature, phases] of byFeature) {
          this.warn(`  ${feature} — phase ${phases.join(", ")} (add a **Verify:** line per phase)`);
        }
        this.info("");
      }
    }

    // Feature 021: test-design findings, only for features that have a tests.md. Non-blocking (exit
    // status unchanged); features without one are listed only under `testDesign.missing` in --json.
    if (report.testDesign && report.testDesign.findings.length > 0) {
      this.info("Test design findings (tests.md):");
      for (const f of report.testDesign.findings) {
        this.warn(`  ${f.feature} — ${f.kind}${f.line ? ` (line ${f.line})` : ""}: ${f.message}`);
      }
      this.info("");
    }

    // Feature 030: located problems in v2 spec or task data. Errors fail the exit status, warnings never do.
    if (report.formatIssues && report.formatIssues.length > 0) {
      this.info("Spec format issues:");
      for (const i of report.formatIssues) {
        const line = `  ${i.file}:${i.line} — [${i.kind}] ${i.message}`;
        if (i.severity === "error") this.error(line);
        else this.warn(line);
      }
      this.info("");
    }

    // Feature 022: decision-record issues. Errors fail the exit status; the section is absent without decisions.
    if (report.decisions && report.decisions.issues.length > 0) {
      this.info("Decision records (.amby/decisions/):");
      for (const i of report.decisions.issues) {
        if (i.level === "error") this.error(`  [${i.kind}] ${i.message}`);
        else this.warn(`  [${i.kind}] ${i.message}`);
      }
      this.info("");
    }

    this.info(
      report.buildable.length > 0
        ? `Buildable now: ${report.buildable.join(", ")}`
        : "Buildable now: (none)",
    );
    if (report.orphans.length > 0) {
      this.warn(`Stories with no tasks: ${report.orphans.join(", ")}`);
    }

    const decl = report.lanes.declarations;
    if (decl.length > 0) {
      const label = (d: (typeof decl)[number]): string => `${d.feature}:${d.task} (${d.issue === "glob" ? "glob" : "no path"})`;
      this.warn(`Tasks without a usable file path: ${decl.map(label).join(", ")}`);
    }

    if (report.issues.length > 0 || conflicts.length > 0 || hasDecisionErrors(report) || hasFormatErrors(report)) return 1;
    this.success("No cycles, dangling references, or lane conflicts.");
    return 0;
  }
}
